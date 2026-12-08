package com.marketintelligence.tradeengine

import com.github.benmanes.caffeine.cache.Caffeine
import com.marketintelligence.tradeengine.config.AppConfig
import com.marketintelligence.tradeengine.models.Candle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.slf4j.LoggerFactory
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.TemporalAdjusters
import java.util.TreeMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

@Serializable
data class FinEdgeQuoteDto(
    val symbol: String,
    val price: Double,
    val open: Double,
    val high: Double,
    val low: Double,
    val changePct: Double,
    val cumVolume: Double,
    val timestampMs: Long
)

@Serializable
data class FinEdgeStatusDto(
    val ok: Boolean,
    val configured: Boolean,
    val feedDelay: String,
    val usedLastMinute: Int,
    val limitPerMinute: Int,
    val totalBars: Int,
    val symbolCount: Int,
    val latestBarIso: String?,
    val watchlistSize: Int,
    val inCollectionWindow: Boolean
)

@Serializable
data class FinEdgeCollectResultDto(
    val ok: Boolean,
    val skipped: Boolean = false,
    val reason: String? = null,
    val requested: Int = 0,
    val recorded: Int = 0,
    val feedDelay: String = "15M_DELAYED",
    val status: FinEdgeStatusDto
)

@Serializable
data class FinEdgeCandlesResponseDto(
    val ok: Boolean,
    val source: String,
    val feedDelay: String = "15M_DELAYED",
    val symbol: String,
    val timeframe: String,
    val count: Int,
    val candles: List<Candle>
)

@Serializable
private data class StoredBarRecord(
    val symbol: String,
    val openTimeMs: Long,
    val open: Double,
    val high: Double,
    val low: Double,
    val close: Double,
    val volume: Double,
    val cumDayVolume: Double,
    val tradingDay: String
)

object FinEdgeClient {
    private val logger = LoggerFactory.getLogger("FinEdgeClient")
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private val istZone = ZoneId.of("Asia/Kolkata")

    private const val MAX_REQ_PER_MIN = 240
    private val requestTimestamps = ArrayDeque<Long>()

    private val INDEX_SYMBOL_MAP = mapOf(
        "NIFTY" to "NIFTY 50",
        "NIFTY50" to "NIFTY 50",
        "NIFTY 50" to "NIFTY 50",
        "NIF50" to "NIFTY 50",
        "BANKNIFTY" to "NIFTY BANK",
        "BANK NIFTY" to "NIFTY BANK",
        "NIFTY BANK" to "NIFTY BANK",
        "NIFBAN" to "NIFTY BANK",
        "SENSEX" to "SENSEX",
        "BSE SENSEX" to "SENSEX",
        "SNSXSENSEX" to "SENSEX",
        "FINNIFTY" to "NIFTY FIN SERVICE",
        "NIFTY FIN SERVICE" to "NIFTY FIN SERVICE",
        "NIFTY FINANCIAL SERVICES" to "NIFTY FIN SERVICE",
        "NIFFINSER" to "NIFTY FIN SERVICE",
        "INDIAVIX" to "INDIA VIX",
        "INDIA VIX" to "INDIA VIX",
        "INDVIX" to "INDIA VIX"
    )

    val CORE_WATCHLIST = listOf(
        "NIFTY 50", "NIFTY BANK", "SENSEX", "NIFTY FIN SERVICE", "INDIA VIX",
        "RELIANCE", "TCS", "HDFCBANK", "ICICIBANK", "INFY", "BHARTIARTL", "SBIN",
        "ITC", "LT", "HINDUNILVR", "KOTAKBANK", "AXISBANK", "BAJFINANCE", "MARUTI",
        "SUNPHARMA", "TITAN", "TATAMOTORS", "NTPC", "ONGC", "M&M", "POWERGRID",
        "ULTRACEMCO", "ADANIENT", "ADANIPORTS", "BAJAJFINSV", "WIPRO", "HCLTECH",
        "COALINDIA", "TATASTEEL", "JSWSTEEL", "ASIANPAINT", "NESTLEIND", "DRREDDY",
        "CIPLA", "EICHERMOT", "GRASIM", "TECHM", "HINDALCO", "INDUSINDBK",
        "SBILIFE", "HDFCLIFE", "BAJAJ-AUTO", "BRITANNIA", "TRENT", "BEL"
    )

    // In-memory 1m candle store backed by trade-engine/data/finedge_candles_1m.json
    private val barsBySymbol = ConcurrentHashMap<String, TreeMap<Long, StoredBarRecord>>()
    private val storeLock = Any()
    private val storeFile = File("data/finedge_candles_1m.json")

    // Caffeine caches for 1D EOD OHLC (1h) and Fundamentals JSON (24h)
    private val dailyOhlcCache = Caffeine.newBuilder()
        .expireAfterWrite(1, TimeUnit.HOURS)
        .maximumSize(500)
        .build<String, List<Candle>>()

    private val fundamentalsCache = Caffeine.newBuilder()
        .expireAfterWrite(24, TimeUnit.HOURS)
        .maximumSize(1000)
        .build<String, String>()

    @Volatile
    private var collectorStarted = false

    init {
        loadFromDisk()
    }

    fun isConfigured(): Boolean = AppConfig.finEdgeApiKey.isNotBlank()

    fun normalizeSymbol(raw: String): String {
        val clean = raw.trim().uppercase()
            .removeSuffix(".NS")
            .removeSuffix(".BO")
            .removePrefix("NSE:")
            .removePrefix("BSE:")
        return INDEX_SYMBOL_MAP[clean] ?: clean
    }

    fun isNseDelayedCollectionWindow(now: ZonedDateTime = ZonedDateTime.now(istZone)): Boolean {
        val dow = now.dayOfWeek
        if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) return false
        val mins = now.hour * 60 + now.minute
        return mins in (9 * 60 + 15)..(15 * 60 + 50)
    }

    @Synchronized
    private fun canConsumeToken(): Boolean {
        val now = System.currentTimeMillis()
        while (requestTimestamps.isNotEmpty() && now - requestTimestamps.first() >= 60_000L) {
            requestTimestamps.removeFirst()
        }
        if (requestTimestamps.size >= MAX_REQ_PER_MIN) return false
        requestTimestamps.addLast(now)
        return true
    }

    @Synchronized
    private fun usedLastMinute(): Int {
        val now = System.currentTimeMillis()
        while (requestTimestamps.isNotEmpty() && now - requestTimestamps.first() >= 60_000L) {
            requestTimestamps.removeFirst()
        }
        return requestTimestamps.size
    }

    private fun httpGet(path: String, queryPairs: List<Pair<String, String>> = emptyList()): String? {
        val key = AppConfig.finEdgeApiKey.trim()
        if (key.isEmpty()) return null
        if (!canConsumeToken()) {
            logger.warn("FinEdge internal rate ceiling reached ($MAX_REQ_PER_MIN req/min)")
            return null
        }

        val base = AppConfig.finEdgeBaseUrl.trim().trimEnd('/')
        val fullPath = if (path.startsWith("/")) path else "/$path"
        val sb = StringBuilder("$base$fullPath?token=${URLEncoder.encode(key, "UTF-8")}")
        for ((k, v) in queryPairs) {
            if (v.isNotEmpty()) {
                sb.append("&").append(URLEncoder.encode(k, "UTF-8"))
                    .append("=").append(URLEncoder.encode(v, "UTF-8"))
            }
        }

        return try {
            val conn = (URL(sb.toString()).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val body = if (code in 200..299) {
                conn.inputStream.bufferedReader().use { it.readText() }
            } else {
                null
            }
            conn.disconnect()
            body?.takeIf { it.isNotBlank() }
        } catch (e: Exception) {
            logger.debug("FinEdge GET failed for $fullPath: ${e.message}")
            null
        }
    }

    private fun numField(obj: JsonObject, vararg keys: String, fallback: Double = 0.0): Double {
        for (k in keys) {
            val prim = obj[k]?.jsonPrimitive ?: continue
            val d = prim.doubleOrNull
                ?: prim.content.replace(",", "").replace("%", "").trim().toDoubleOrNull()
            if (d != null && d.isFinite()) return d
        }
        return fallback
    }

    private fun parseQuoteObject(symbol: String, obj: JsonObject): FinEdgeQuoteDto? {
        val price = numField(obj, "current_price", "price", "last_price", "ltp", "close", "close_price")
        if (price <= 0.0) return null
        val open = numField(obj, "open_price", "open", fallback = price)
        val high = numField(obj, "high_price", "high", fallback = price)
        val low = numField(obj, "low_price", "low", fallback = price)
        val changePct = numField(obj, "change_pct", "change", "change_percent", fallback = 0.0)
        // Strict zero-fabrication rule: only record authentic reported volume
        val cumVolume = max(0.0, numField(obj, "volume", "vol", fallback = 0.0))
        val tsRaw = obj["tradetime"]?.jsonPrimitive?.content ?: obj["timestamp"]?.jsonPrimitive?.content
        val minValidEpochMs = 1_577_836_800_000L // 2020-01-01T00:00:00Z (guards Go zero-time 0001-01-01T00:00:00Z)
        val tsMs = try {
            val parsed = if (!tsRaw.isNullOrBlank()) Instant.parse(tsRaw).toEpochMilli() else 0L
            if (parsed >= minValidEpochMs) parsed else System.currentTimeMillis()
        } catch (_: Exception) {
            System.currentTimeMillis()
        }
        return FinEdgeQuoteDto(
            symbol = normalizeSymbol(symbol),
            price = price,
            open = open,
            high = high,
            low = low,
            changePct = changePct,
            cumVolume = cumVolume,
            timestampMs = tsMs
        )
    }

    fun fetchSingleQuote(symbol: String): FinEdgeQuoteDto? {
        val mapped = normalizeSymbol(symbol)
        val body = httpGet("/quote", listOf("symbol" to mapped)) ?: return null
        return try {
            val root = json.parseToJsonElement(body).jsonObject
            val nested = root[mapped]?.jsonObject ?: root
            parseQuoteObject(mapped, nested)
        } catch (_: Exception) {
            null
        }
    }

    fun fetchIndexQuotes(): List<FinEdgeQuoteDto> {
        val body = httpGet("/index/market-price/daily-feed") ?: return emptyList()
        return try {
            val el = json.parseToJsonElement(body)
            val arr = if (el is JsonObject) el["data"]?.jsonArray else el.jsonArray
            if (arr == null) return emptyList()
            arr.mapNotNull { item ->
                val obj = item as? JsonObject ?: return@mapNotNull null
                val sym = obj["index_symbol"]?.jsonPrimitive?.content
                    ?: obj["index_name"]?.jsonPrimitive?.content
                    ?: return@mapNotNull null
                parseQuoteObject(sym, obj)
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    /**
     * Uses official repeated-param batching (`?symbol=A&symbol=B`, up to 100/request)
     * plus `/index/market-price/daily-feed`, with per-symbol fallback for evaluation keys.
     */
    fun fetchBatchQuotes(symbols: List<String>): List<FinEdgeQuoteDto> {
        if (!isConfigured() || symbols.isEmpty()) return emptyList()
        val normalized = symbols.map { normalizeSymbol(it) }.distinct()
        val indexNames = INDEX_SYMBOL_MAP.values.toSet()
        val wantedIndices = normalized.filter { it in indexNames }
        val wantedEquities = normalized.filter { it !in indexNames }

        val out = mutableListOf<FinEdgeQuoteDto>()
        val seen = mutableSetOf<String>()

        if (wantedIndices.isNotEmpty()) {
            for (q in fetchIndexQuotes()) {
                if (q.symbol in wantedIndices && seen.add(q.symbol)) out.add(q)
            }
        }

        for (chunk in wantedEquities.chunked(100)) {
            val body = httpGet("/quote", chunk.map { "symbol" to it })
            var batchHits = 0
            if (body != null) {
                try {
                    val root = json.parseToJsonElement(body).jsonObject
                    for (sym in chunk) {
                        val entry = root[sym] as? JsonObject ?: continue
                        val q = parseQuoteObject(sym, entry)
                        if (q != null && seen.add(q.symbol)) {
                            out.add(q)
                            batchHits++
                        }
                    }
                } catch (_: Exception) {}
            }
            // Fallback for free/evaluation keys where 1 restricted symbol rejects the batch
            if (batchHits == 0) {
                for (sym in chunk) {
                    val q = fetchSingleQuote(sym)
                    if (q != null && seen.add(q.symbol)) out.add(q)
                }
            }
        }

        return out
    }

    fun upsertQuoteTick(q: FinEdgeQuoteDto) {
        if (q.price <= 0.0) return
        val bucketMs = (q.timestampMs / 60_000L) * 60_000L
        val tradingDay = Instant.ofEpochMilli(q.timestampMs).atZone(istZone).toLocalDate().toString()
        val safeCum = max(0.0, q.cumVolume)

        synchronized(storeLock) {
            val map = barsBySymbol.computeIfAbsent(q.symbol) { TreeMap() }
            val existing = map[bucketMs]
            if (existing != null) {
                val deltaVol = if (safeCum > existing.cumDayVolume) safeCum - existing.cumDayVolume else 0.0
                map[bucketMs] = existing.copy(
                    high = max(existing.high, q.price),
                    low = min(existing.low, q.price),
                    close = q.price,
                    volume = existing.volume + deltaVol,
                    cumDayVolume = max(existing.cumDayVolume, safeCum)
                )
            } else {
                val prev = map.lowerEntry(bucketMs)?.value
                val barVol = if (prev != null && prev.tradingDay == tradingDay && safeCum > prev.cumDayVolume) {
                    safeCum - prev.cumDayVolume
                } else {
                    0.0
                }
                map[bucketMs] = StoredBarRecord(
                    symbol = q.symbol,
                    openTimeMs = bucketMs,
                    open = q.price,
                    high = q.price,
                    low = q.price,
                    close = q.price,
                    volume = barVol,
                    cumDayVolume = safeCum,
                    tradingDay = tradingDay
                )
                // Keep at most 15,000 1m bars (~40 trading days) per symbol in memory
                while (map.size > 15_000) {
                    map.pollFirstEntry()
                }
            }
        }
    }

    fun collectOnce(symbols: List<String> = CORE_WATCHLIST, force: Boolean = false): FinEdgeCollectResultDto {
        if (!isConfigured()) {
            return FinEdgeCollectResultDto(
                ok = false,
                reason = "FINEDGE_API_KEY is not configured in trade-engine/config.properties",
                status = getStatus()
            )
        }
        if (!force && !isNseDelayedCollectionWindow()) {
            return FinEdgeCollectResultDto(
                ok = true,
                skipped = true,
                reason = "Outside NSE delayed window (Mon-Fri 09:15-15:50 IST)",
                status = getStatus()
            )
        }
        val quotes = fetchBatchQuotes(symbols)
        for (q in quotes) upsertQuoteTick(q)
        if (quotes.isNotEmpty()) saveToDisk()
        return FinEdgeCollectResultDto(
            ok = true,
            requested = symbols.size,
            recorded = quotes.size,
            status = getStatus()
        )
    }

    fun getCandles(rawSymbol: String, timeframe: String, limit: Int = 300): FinEdgeCandlesResponseDto {
        val symbol = normalizeSymbol(rawSymbol)
        val tf = timeframe.trim()
        val safeLimit = limit.coerceIn(10, 1000)

        if (tf.equals("1D", ignoreCase = true) || tf.equals("1W", ignoreCase = true) || tf == "1M") {
            val daily = fetchDailyOhlcCached(symbol)
            val resultCandles = when {
                tf.equals("1W", ignoreCase = true) -> aggregateDailyToWeekly(symbol, daily)
                tf == "1M" -> aggregateDailyToMonthly(symbol, daily)
                else -> daily
            }
            val slice = resultCandles.takeLast(safeLimit)
            return FinEdgeCandlesResponseDto(
                ok = true,
                source = "FINEDGE_DAILY_QUOTES",
                symbol = symbol,
                timeframe = tf,
                count = slice.size,
                candles = slice
            )
        }

        val intervalMs = when (tf.lowercase()) {
            "1m" -> 60_000L
            "3m" -> 180_000L
            "5m" -> 300_000L
            "15m" -> 900_000L
            "30m" -> 1_800_000L
            "1h", "60m" -> 3_600_000L
            "4h" -> 14_400_000L
            else -> 900_000L
        }

        val rawBars = synchronized(storeLock) {
            barsBySymbol[symbol]?.values?.toList() ?: emptyList()
        }
        val nowMs = System.currentTimeMillis()

        val aggregated = if (intervalMs == 60_000L) {
            rawBars.takeLast(safeLimit).map { b ->
                Candle(
                    symbol = symbol,
                    timeframe = tf,
                    openTime = b.openTimeMs,
                    open = b.open,
                    high = b.high,
                    low = b.low,
                    close = b.close,
                    volume = b.volume,
                    closeTime = b.openTimeMs + 60_000L,
                    isClosed = b.openTimeMs + 60_000L <= nowMs
                )
            }
        } else {
            val buckets = TreeMap<Long, Candle>()
            for (b in rawBars) {
                val aligned = (b.openTimeMs / intervalMs) * intervalMs
                val prev = buckets[aligned]
                if (prev == null) {
                    buckets[aligned] = Candle(
                        symbol = symbol,
                        timeframe = tf,
                        openTime = aligned,
                        open = b.open,
                        high = b.high,
                        low = b.low,
                        close = b.close,
                        volume = b.volume,
                        closeTime = aligned + intervalMs,
                        isClosed = aligned + intervalMs <= nowMs
                    )
                } else {
                    buckets[aligned] = prev.copy(
                        high = max(prev.high, b.high),
                        low = min(prev.low, b.low),
                        close = b.close,
                        volume = prev.volume + b.volume
                    )
                }
            }
            buckets.values.toList().takeLast(safeLimit)
        }

        return FinEdgeCandlesResponseDto(
            ok = true,
            source = "FINEDGE_TRADE_ENGINE_COLLECTOR",
            symbol = symbol,
            timeframe = tf,
            count = aggregated.size,
            candles = aggregated
        )
    }

    private fun aggregateDailyToWeekly(symbol: String, daily: List<Candle>): List<Candle> {
        if (daily.isEmpty()) return emptyList()
        val nowMs = System.currentTimeMillis()
        val buckets = TreeMap<Long, Candle>()
        for (c in daily) {
            val date = Instant.ofEpochMilli(c.openTime).atZone(istZone).toLocalDate()
            val monday = date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            val weekStartMs = monday.atStartOfDay(istZone).toInstant().toEpochMilli()
            val weekEndMs = monday.plusDays(7).atStartOfDay(istZone).toInstant().toEpochMilli()
            val prev = buckets[weekStartMs]
            if (prev == null) {
                buckets[weekStartMs] = c.copy(
                    symbol = symbol,
                    timeframe = "1W",
                    openTime = weekStartMs,
                    closeTime = weekEndMs,
                    isClosed = weekEndMs <= nowMs
                )
            } else {
                buckets[weekStartMs] = prev.copy(
                    high = max(prev.high, c.high),
                    low = min(prev.low, c.low),
                    close = c.close,
                    volume = prev.volume + c.volume
                )
            }
        }
        return buckets.values.toList()
    }

    private fun aggregateDailyToMonthly(symbol: String, daily: List<Candle>): List<Candle> {
        if (daily.isEmpty()) return emptyList()
        val nowMs = System.currentTimeMillis()
        val buckets = TreeMap<Long, Candle>()
        for (c in daily) {
            val date = Instant.ofEpochMilli(c.openTime).atZone(istZone).toLocalDate()
            val firstOfMonth = date.withDayOfMonth(1)
            val monthStartMs = firstOfMonth.atStartOfDay(istZone).toInstant().toEpochMilli()
            val monthEndMs = firstOfMonth.plusMonths(1).atStartOfDay(istZone).toInstant().toEpochMilli()
            val prev = buckets[monthStartMs]
            if (prev == null) {
                buckets[monthStartMs] = c.copy(
                    symbol = symbol,
                    timeframe = "1M",
                    openTime = monthStartMs,
                    closeTime = monthEndMs,
                    isClosed = monthEndMs <= nowMs
                )
            } else {
                buckets[monthStartMs] = prev.copy(
                    high = max(prev.high, c.high),
                    low = min(prev.low, c.low),
                    close = c.close,
                    volume = prev.volume + c.volume
                )
            }
        }
        return buckets.values.toList()
    }

    private fun fetchDailyOhlcCached(symbol: String): List<Candle> {
        dailyOhlcCache.getIfPresent(symbol)?.let { return it }
        if (!isConfigured()) return emptyList()

        val currentYear = LocalDate.now(istZone).year
        val fromYear = (currentYear - 10).toString()
        val toYear = currentYear.toString()
        val isIndex = symbol in INDEX_SYMBOL_MAP.values

        val body = if (isIndex) {
            httpGet(
                "/index/market-price/historical",
                listOf(
                    "index_symbol" to symbol,
                    "from_date" to "$fromYear-01-01",
                    "to_date" to "$toYear-12-31"
                )
            )
        } else {
            httpGet(
                "/daily-quotes/${URLEncoder.encode(symbol, "UTF-8")}",
                listOf("from" to fromYear, "to" to toYear)
            )
        } ?: return emptyList()

        val candles = mutableListOf<Candle>()
        try {
            val root = json.parseToJsonElement(body)
            val rows = when {
                root is JsonObject && root["price"] != null -> root["price"]!!.jsonArray
                root is JsonObject && root["rows"] != null -> root["rows"]!!.jsonArray
                else -> root.jsonArray
            }
            for (item in rows) {
                val obj = item as? JsonObject ?: continue
                val dateStr = (obj["quote_date"] ?: obj["quotes_date"] ?: obj["date"])?.jsonPrimitive?.content ?: continue
                val ms = try {
                    LocalDate.parse(dateStr.take(10)).atStartOfDay(istZone).toInstant().toEpochMilli()
                } catch (_: Exception) {
                    continue
                }
                val op = numField(obj, "open_price", "open")
                val hi = numField(obj, "high_price", "high", fallback = op)
                val lo = numField(obj, "low_price", "low", fallback = op)
                val cl = numField(obj, "close_price", "close")
                val vol = max(0.0, numField(obj, "volume", fallback = 0.0))
                if (op <= 0.0 || cl <= 0.0) continue
                candles.add(
                    Candle(
                        symbol = symbol,
                        timeframe = "1D",
                        openTime = ms,
                        open = op,
                        high = max(hi, max(op, cl)),
                        low = min(if (lo > 0) lo else min(op, cl), min(op, cl)),
                        close = cl,
                        volume = vol,
                        closeTime = ms + 86_400_000L,
                        isClosed = true
                    )
                )
            }
        } catch (e: Exception) {
            logger.warn("FinEdge daily parse error for $symbol: ${e.message}")
        }

        candles.sortBy { it.openTime }
        if (candles.isNotEmpty()) dailyOhlcCache.put(symbol, candles)
        return candles
    }

    /**
     * Returns 24h-cached raw JSON payload combining profile, profitability ratios,
     * annual P&L financials, and quarterly shareholding.
     */
    fun getFundamentalsJson(rawSymbol: String): String? {
        val symbol = normalizeSymbol(rawSymbol)
        fundamentalsCache.getIfPresent(symbol)?.let { return it }
        if (!isConfigured()) return null

        val enc = URLEncoder.encode(symbol, "UTF-8")
        val profile = httpGet("/company-profile/$enc")
        val ratios = httpGet("/ratios/$enc", listOf("statement_type" to "c", "ratio_type" to "pr"))
        val financials = httpGet(
            "/financials/$enc",
            listOf("statement_type" to "c", "statement_code" to "pl", "period" to "annual")
        )
        val shareholding = httpGet("/shareholdings/summary/$enc", listOf("period" to "quarterly"))

        if (profile == null && ratios == null && financials == null && shareholding == null) return null

        val payload = """{"ok":true,"source":"FINEDGE","symbol":"$symbol","fetchedAt":"${Instant.now()}","profile":${profile ?: "null"},"ratios":${ratios ?: "null"},"financials":${financials ?: "null"},"shareholding":${shareholding ?: "null"}}"""
        fundamentalsCache.put(symbol, payload)
        return payload
    }

    fun getStatus(): FinEdgeStatusDto {
        var total = 0
        var latestMs = 0L
        val symCount: Int
        synchronized(storeLock) {
            symCount = barsBySymbol.size
            for (map in barsBySymbol.values) {
                total += map.size
                val last = map.lastKeyOrNull()
                if (last != null && last > latestMs) latestMs = last
            }
        }
        return FinEdgeStatusDto(
            ok = true,
            configured = isConfigured(),
            feedDelay = "15M_DELAYED",
            usedLastMinute = usedLastMinute(),
            limitPerMinute = MAX_REQ_PER_MIN,
            totalBars = total,
            symbolCount = symCount,
            latestBarIso = if (latestMs > 0L) Instant.ofEpochMilli(latestMs).toString() else null,
            watchlistSize = CORE_WATCHLIST.size,
            inCollectionWindow = isNseDelayedCollectionWindow()
        )
    }

    private fun TreeMap<Long, StoredBarRecord>.lastKeyOrNull(): Long? =
        if (isEmpty()) null else lastKey()

    fun startCollector(scope: CoroutineScope) {
        if (collectorStarted) return
        collectorStarted = true
        scope.launch(Dispatchers.IO) {
            logger.info("FinEdge background collector initialized (configured=${isConfigured()}, watchlist=${CORE_WATCHLIST.size})")
            while (isActive) {
                try {
                    if (isConfigured() && isNseDelayedCollectionWindow()) {
                        val res = collectOnce(CORE_WATCHLIST, force = false)
                        logger.info("FinEdge collector tick: recorded=${res.recorded}/${res.requested}, totalBars=${res.status.totalBars}")
                    }
                } catch (e: Exception) {
                    logger.warn("FinEdge collector tick failed: ${e.message}")
                }
                delay(60_000L)
            }
        }
    }

    private fun saveToDisk() {
        try {
            val all = synchronized(storeLock) {
                barsBySymbol.values.flatMap { it.values }
            }
            storeFile.parentFile?.mkdirs()
            val tmp = File(storeFile.parentFile, "${storeFile.name}.tmp")
            tmp.writeText(json.encodeToString(all))
            tmp.renameTo(storeFile)
        } catch (e: Exception) {
            logger.warn("Failed to persist FinEdge candles: ${e.message}")
        }
    }

    private fun loadFromDisk() {
        try {
            if (!storeFile.exists()) return
            val records = json.decodeFromString<List<StoredBarRecord>>(storeFile.readText())
            val minValidEpochMs = 1_577_836_800_000L
            synchronized(storeLock) {
                for (r in records) {
                    if (r.openTimeMs >= minValidEpochMs) {
                        barsBySymbol.computeIfAbsent(r.symbol) { TreeMap() }[r.openTimeMs] = r
                    }
                }
            }
            logger.info("Loaded ${records.size} persisted FinEdge 1m bars from ${storeFile.path}")
        } catch (e: Exception) {
            logger.warn("Could not load persisted FinEdge candles: ${e.message}")
        }
    }
}
