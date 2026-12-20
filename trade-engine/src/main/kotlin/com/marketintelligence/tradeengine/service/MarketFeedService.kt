package com.marketintelligence.tradeengine.service

import com.marketintelligence.tradeengine.BinanceClient
import com.marketintelligence.tradeengine.LivePrice
import com.marketintelligence.tradeengine.config.AppConfig
import com.marketintelligence.tradeengine.tickCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.slf4j.LoggerFactory
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.DayOfWeek
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToLong

@Serializable
data class MacroItemDto(
    val symbol: String,
    val value: String,
    val change: Double,
    val changePercent: Double
)

object MarketFeedService {
    private val logger = LoggerFactory.getLogger(MarketFeedService::class.java)
    private val jsonParser = Json { ignoreUnknownKeys = true; isLenient = true }

    // ─── Caches & Rate Limits ────────────────────────────────────────────────
    private const val LIVE_PRICES_CACHE_TTL_MS = 2_500L
    private const val MACRO_CACHE_TTL_MS = 15_000L
    private const val QUOTE_CACHE_TTL_MS = 15_000L

    // Twelve Data Free Tier = 800 credits/day & 8 credits/min PER API key (safe cap: 750/day per key).
    // US Stocks (7) + US Index ETFs (4) = 11 credits/cycle.
    // Dynamically scales refresh cadence & daily cap by configured key count (1, 2, or 3 keys) with round-robin rotation:
    //   1 key  (750/day):  Open 7.0m (56×11=616)  + Closed 90m (12×11=132) =  748/day
    //   2 keys (1500/day): Open 3.5m (112×11=1232)+ Closed 60m (18×11=198) = 1430/day
    //   3 keys (2250/day): Open 2.5m (156×11=1716)+ Closed 60m (18×11=198) = 1914/day (leaves ~486/day headroom for chart/F&O)
    private const val TD_PER_KEY_DAILY_CAP = 750
    private const val TD_PER_KEY_MIN_SPACING_MS = 65_000L

    private val tdMutex = Mutex()
    @Volatile private var tdUsStockCache: Map<String, LivePrice> = emptyMap()
    @Volatile private var tdUsLastFetchTs: Long = 0L
    @Volatile private var tdUsIndexCache: Map<String, LivePrice> = emptyMap()
    @Volatile private var tdUsIndexLastFetchTs: Long = 0L
    private val tdDailyCreditsUsed = AtomicInteger(0)
    private val tdKeyRotationIdx = AtomicInteger(0)
    @Volatile private var tdUtcDay: Int = utcDayOfYear()
    private val tdExhaustedUntilUtcMs = ConcurrentHashMap<String, Long>()
    private val tdKeyLastCallTs = ConcurrentHashMap<String, Long>()

    // Daily-calibrated Cash-Index-to-ETF scale ratios (updated once per hour from Yahoo so SPX/NASDAQ/DJI/VIX match exact cash index levels)
    private val cashToEtfRatios = ConcurrentHashMap<String, Double>(
        mapOf(
            "SPX" to 10.035,
            "NASDAQ" to 37.21,
            "NDX" to 40.15,
            "DJI" to 100.05,
            "VIX" to 1.028
        )
    )
    @Volatile private var lastRatioCalibTs: Long = 0L
    private const val RATIO_CALIB_TTL_MS = 60 * 60 * 1000L

    @Volatile private var livePricesCache: List<LivePrice>? = null
    @Volatile private var livePricesCacheTs: Long = 0L
    private val livePricesMutex = Mutex()

    @Volatile private var macroCache: List<MacroItemDto>? = null
    @Volatile private var macroCacheTs: Long = 0L

    private val singleQuoteCache = ConcurrentHashMap<String, Pair<Long, LivePrice>>()

    // ─── Symbol Maps ─────────────────────────────────────────────────────────
    private val US_STOCKS = listOf("NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "META", "GOOGL")
    private val US_INDEX_ETFS = listOf("SPY", "QQQ", "DIA", "VIXY")

    private val INDIAN_YAHOO_MAP = linkedMapOf(
        "NIFTY" to "^NSEI",
        "NIFTY 50" to "^NSEI",
        "BANKNIFTY" to "^NSEBANK",
        "BANK NIFTY" to "^NSEBANK",
        "SENSEX" to "^BSESN",
        "BSE SENSEX" to "^BSESN",
        "FINNIFTY" to "NIFTY_FIN_SERVICE.NS",
        "NIFTY FINANCIAL" to "NIFTY_FIN_SERVICE.NS",
        "MIDCPNIFTY" to "NIFTY_MID_SELECT.NS",
        "BANKEX" to "BSE-BANK.BO",
        "INDIAVIX" to "^INDIAVIX",
        "RELIANCE" to "RELIANCE.NS",
        "TCS" to "TCS.NS",
        "HDFCBANK" to "HDFCBANK.NS",
        "INFY" to "INFY.NS",
        "ICICIBANK" to "ICICIBANK.NS",
        "TATAMOTORS" to "TMPV.NS",
        "SBIN" to "SBIN.NS",
        "BHARTIARTL" to "BHARTIARTL.NS",
        "ITC" to "ITC.NS",
        "LT" to "LT.NS"
    )

    private val US_INDEX_YAHOO_MAP = linkedMapOf(
        "SPX" to "^GSPC",
        "S&P 500" to "^GSPC",
        "DJI" to "^DJI",
        "DOW JONES" to "^DJI",
        "NASDAQ" to "^IXIC",
        "NDX" to "^NDX",
        "NASDAQ 100" to "^NDX",
        "VIX" to "^VIX"
    )

    private val UAE_YAHOO_MAP = linkedMapOf(
        "EMAAR" to "EMAAR.AE",
        "DEWA" to "DEWA.AE",
        "SALIK" to "SALIK.AE",
        "DIB" to "DIB.AE",
        "DFMGI" to "DFMGI.AE",
        "ADXGI" to "FADGI.FGI",
        "ADX" to "FADGI.FGI",
        "FTSE ADX 15" to "FADX15.FGI",
        "FAB" to "FAB.AE",
        "ALDAR" to "ALDAR.AE",
        "ADNOC" to "ADNOCDIST.AE",
        "ENBD" to "EMIRATESNBD.AE",
        "EMIRATESNBD" to "EMIRATESNBD.AE",
        "AIRARABIA" to "AIRARABIA.AE",
        "DFM" to "DFM.AE"
    )

    private val COMMODITIES_FOREX_YAHOO_MAP = linkedMapOf(
        "GOLD" to "GC=F",
        "XAU/USD" to "GC=F",
        "XAUUSD" to "GC=F",
        "SILVER" to "SI=F",
        "XAG/USD" to "SI=F",
        "XAGUSD" to "SI=F",
        "COPPER" to "HG=F",
        "PLATINUM" to "PL=F",
        "PALLADIUM" to "PA=F",
        "ALUMINIUM" to "ALI=F",
        "ZINC" to "ZNC=F",
        "CRUDEOIL" to "CL=F",
        "CRUDE OIL" to "CL=F",
        "WTI" to "CL=F",
        "WTI CRUDE" to "CL=F",
        "BRENT" to "BZ=F",
        "BRENT CRUDE" to "BZ=F",
        "NATGAS" to "NG=F",
        "NATURAL GAS" to "NG=F",
        "EUR/USD" to "EURUSD=X",
        "EURUSD" to "EURUSD=X",
        "GBP/USD" to "GBPUSD=X",
        "GBPUSD" to "GBPUSD=X",
        "USD/JPY" to "JPY=X",
        "USDJPY" to "JPY=X",
        "USD/INR" to "INR=X",
        "USDINR" to "INR=X",
        "USD/CAD" to "CAD=X",
        "USDCAD" to "CAD=X",
        "AUD/CAD" to "AUDCAD=X",
        "AUDCAD" to "AUDCAD=X",
        "USD/CHF" to "CHF=X",
        "USDCHF" to "CHF=X",
        "AUD/USD" to "AUDUSD=X",
        "AUDUSD" to "AUDUSD=X",
        "NZD/USD" to "NZDUSD=X",
        "NZDUSD" to "NZDUSD=X",
        "EUR/GBP" to "EURGBP=X",
        "EURGBP" to "EURGBP=X",
        "USD/AED" to "AED=X",
        "USDAED" to "AED=X"
    )

    private val MACRO_YAHOO_MAP = linkedMapOf(
        "DXY" to "DX-Y.NYB",
        "XAU/USD" to "GC=F",
        "GOLD" to "GC=F",
        "XAG/USD" to "SI=F",
        "SILVER" to "SI=F",
        "US10Y" to "^TNX",
        "BRENT" to "BZ=F",
        "WTI" to "CL=F",
        "NATGAS" to "NG=F",
        "COPPER" to "HG=F",
        "VIX" to "^VIX",
        "EUR/USD" to "EURUSD=X",
        "GBP/USD" to "GBPUSD=X",
        "USD/JPY" to "JPY=X",
        "USD/INR" to "INR=X",
        "USD/CAD" to "CAD=X",
        "AUD/CAD" to "AUDCAD=X",
        "USD/CHF" to "CHF=X",
        "AUD/USD" to "AUDUSD=X"
    )

    private val CRYPTO_LIST = listOf(
        "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE",
        "ADA", "AVAX", "LINK", "DOT", "MATIC", "SHIB"
    )

    private val US_KNOWN_SYMBOLS = setOf(
        "SPX", "S&P 500", "SP500", "NDX", "NASDAQ", "NASDAQ 100", "DJI", "DOW JONES", "DOW", "VIX",
        "NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "META", "GOOGL", "GOOG", "AMD", "NFLX",
        "INTC", "JPM", "V", "WMT", "DIS", "SPY", "QQQ", "DIA", "IWM", "PLTR", "COIN", "UAE"
    )

    // ─── Helpers ─────────────────────────────────────────────────────────────
    private fun utcDayOfYear(): Int =
        Calendar.getInstance(TimeZone.getTimeZone("UTC")).get(Calendar.DAY_OF_YEAR)

    private fun nextUtcMidnightMs(): Long {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
        cal.add(Calendar.DAY_OF_YEAR, 1)
        cal.set(Calendar.HOUR_OF_DAY, 0)
        cal.set(Calendar.MINUTE, 0)
        cal.set(Calendar.SECOND, 0)
        cal.set(Calendar.MILLISECOND, 0)
        return cal.timeInMillis
    }

    private fun isUsMarketOpenNow(): Boolean {
        val ny = ZonedDateTime.now(ZoneId.of("America/New_York"))
        if (ny.dayOfWeek == DayOfWeek.SATURDAY || ny.dayOfWeek == DayOfWeek.SUNDAY) return false
        val totalMin = ny.hour * 60 + ny.minute
        return totalMin in (9 * 60 + 25)..(16 * 60 + 5)
    }

    private fun roundTo(value: Double, decimals: Int): Double {
        val factor = 10.0.pow(decimals)
        return (value * factor).roundToLong() / factor
    }

    private fun getConfiguredTwelveDataKeys(): List<String> =
        listOf(AppConfig.twelveDataApiKey, AppConfig.twelveDataBackupKey, AppConfig.twelveDataKey3)
            .map { it.trim() }
            .filter { it.isNotBlank() }
            .distinct()

    private fun getTdUsOpenTtlMs(): Long = when (getConfiguredTwelveDataKeys().size) {
        0, 1 -> 7 * 60 * 1000L        // 1 key: 7.0 min (748/750 credits/day)
        else -> 210_000L              // 2+ keys: 3.5 min (1430 credits/day, ample headroom for US + on-demand)
    }

    private fun getTdUsClosedTtlMs(): Long =
        if (getConfiguredTwelveDataKeys().size >= 2) 60 * 60 * 1000L else 90 * 60 * 1000L

    private fun getAvailableTwelveDataKeys(now: Long, batchCost: Int): List<String> {
        val today = utcDayOfYear()
        if (today != tdUtcDay) {
            tdUtcDay = today
            tdDailyCreditsUsed.set(0)
            tdExhaustedUntilUtcMs.clear()
            tdKeyLastCallTs.clear()
        }
        val configured = getConfiguredTwelveDataKeys()
        if (configured.isEmpty()) return emptyList()

        val totalDailyCap = TD_PER_KEY_DAILY_CAP * configured.size
        if (tdDailyCreditsUsed.get() + batchCost > totalDailyCap) return emptyList()

        val active = configured.filter { key ->
            val until = tdExhaustedUntilUtcMs[key] ?: 0L
            if (until <= now) {
                if (until > 0L) tdExhaustedUntilUtcMs.remove(key)
                true
            } else {
                false
            }
        }
        if (active.isEmpty()) return emptyList()

        // Round-robin rotation starting at next index, preferring keys whose 65s per-key minute window is clear
        val start = Math.floorMod(tdKeyRotationIdx.getAndIncrement(), active.size)
        val rotated = (0 until active.size).map { active[(start + it) % active.size] }
        return rotated.filter { key ->
            val lastCall = tdKeyLastCallTs[key] ?: 0L
            lastCall == 0L || (now - lastCall >= TD_PER_KEY_MIN_SPACING_MS)
        }
    }

    private data class YahooQuote(
        val ltp: Double,
        val change: Double,
        val changePercent: Double,
        val timestampMs: Long
    )

    private fun fetchYahooChartQuote(yahooSym: String, decimals: Int = 2): YahooQuote? {
        return try {
            val encoded = URLEncoder.encode(yahooSym, "UTF-8")
            val url = URL("https://query1.finance.yahoo.com/v8/finance/chart/$encoded?interval=1d&range=2d")
            val conn = url.openConnection() as HttpURLConnection
            conn.connectTimeout = 2500
            conn.readTimeout = 2500
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            if (conn.responseCode != 200) return null

            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val root = jsonParser.parseToJsonElement(body).jsonObject
            val result0 = root["chart"]?.jsonObject?.get("result")?.jsonArray?.firstOrNull()?.jsonObject ?: return null
            val meta = result0["meta"]?.jsonObject ?: return null
            val rawPrice = meta["regularMarketPrice"]?.jsonPrimitive?.doubleOrNull ?: return null
            if (rawPrice <= 0.0) return null

            val closes = result0["indicators"]?.jsonObject
                ?.get("quote")?.jsonArray?.firstOrNull()?.jsonObject
                ?.get("close")?.jsonArray
                ?.mapNotNull { it.jsonPrimitive.doubleOrNull }
                ?.filter { it > 0.0 }
                ?: emptyList()

            val chartPrev = meta["chartPreviousClose"]?.jsonPrimitive?.doubleOrNull ?: rawPrice
            val prevClose = if (closes.size >= 2) closes[closes.size - 2] else chartPrev
            val ltp = roundTo(rawPrice, decimals)
            val change = roundTo(ltp - prevClose, decimals)
            val changePct = roundTo(((ltp - prevClose) / max(0.0001, prevClose)) * 100.0, 2)
            val marketTime = meta["regularMarketTime"]?.jsonPrimitive?.content?.toLongOrNull()
            val tsMs = if (marketTime != null && marketTime > 0L) marketTime * 1000L else System.currentTimeMillis()

            YahooQuote(ltp, change, changePct, tsMs)
        } catch (_: Exception) {
            null
        }
    }

    private fun fetchTwelveDataBatch(symbols: List<String>, tokenBase: Long, now: Long): Map<String, LivePrice> {
        val batchCost = symbols.size
        val keys = getAvailableTwelveDataKeys(now, batchCost)
        val freshMap = LinkedHashMap<String, LivePrice>()

        for (apiKey in keys) {
            try {
                val encodedSyms = URLEncoder.encode(symbols.joinToString(","), "UTF-8")
                val encodedKey = URLEncoder.encode(apiKey, "UTF-8")
                val url = URL("https://api.twelvedata.com/quote?symbol=$encodedSyms&apikey=$encodedKey")
                val conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 3000
                conn.readTimeout = 3500
                conn.setRequestProperty("Accept", "application/json")

                val status = conn.responseCode
                val stream = if (status in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
                val root = try { jsonParser.parseToJsonElement(body).jsonObject } catch (_: Exception) { null }
                val errCode = root?.get("code")?.jsonPrimitive?.content?.toIntOrNull()
                val errMsg = root?.get("message")?.jsonPrimitive?.content?.lowercase() ?: ""
                val isDailyExhausted = errMsg.contains("for the day") || errMsg.contains("daily limit") || errMsg.contains("daily")
                val isMinuteThrottled = errMsg.contains("current minute") || errMsg.contains("per minute")
                if (status == 429 || errCode == 429 || (root?.get("status")?.jsonPrimitive?.content == "error" && (errMsg.contains("run out of api credits") || isDailyExhausted))) {
                    if (isDailyExhausted && !isMinuteThrottled) {
                        tdExhaustedUntilUtcMs[apiKey] = nextUtcMidnightMs()
                    } else {
                        // Per-minute 429 resets in 60s — cool down this key for 65s instead of blacklisting until UTC midnight
                        tdKeyLastCallTs[apiKey] = now
                    }
                    continue
                }

                tdDailyCreditsUsed.addAndGet(batchCost)
                tdKeyLastCallTs[apiKey] = now
                if (status in 200..299 && root != null) {
                    symbols.forEachIndexed { idx, sym ->
                        val item = root[sym]?.jsonObject ?: return@forEachIndexed
                        val price = item["close"]?.jsonPrimitive?.doubleOrNull ?: return@forEachIndexed
                        if (price > 0.0) {
                            val chg = item["change"]?.jsonPrimitive?.doubleOrNull ?: 0.0
                            val pct = item["percent_change"]?.jsonPrimitive?.doubleOrNull ?: 0.0
                            freshMap[sym] = LivePrice(
                                instrumentToken = tokenBase + idx,
                                symbol = sym,
                                ltp = roundTo(price, 2),
                                change = roundTo(chg, 2),
                                changePercent = roundTo(pct, 2),
                                timestamp = now
                            )
                        }
                    }
                    if (freshMap.isNotEmpty()) break
                }
            } catch (e: Exception) {
                logger.warn("[MarketFeedService] Twelve Data batch warning (${symbols.joinToString(",")}): ${e.message}")
            }
        }
        return freshMap
    }

    private fun calibrateCashToEtfRatiosIfNeeded(etfQuotes: Map<String, LivePrice>, now: Long) {
        if (etfQuotes.isEmpty() || (now - lastRatioCalibTs < RATIO_CALIB_TTL_MS && lastRatioCalibTs > 0L)) return
        val pairs = listOf(
            Triple("SPX", "^GSPC", "SPY"),
            Triple("NASDAQ", "^IXIC", "QQQ"),
            Triple("NDX", "^NDX", "QQQ"),
            Triple("DJI", "^DJI", "DIA"),
            Triple("VIX", "^VIX", "VIXY")
        )
        var anyCalibrated = false
        for ((cashSym, yahooCash, etfSym) in pairs) {
            val etfPrice = etfQuotes[etfSym]?.ltp ?: continue
            if (etfPrice <= 0.0) continue
            val cashQ = fetchYahooChartQuote(yahooCash, 2) ?: continue
            if (cashQ.ltp > 0.0) {
                cashToEtfRatios[cashSym] = cashQ.ltp / etfPrice
                anyCalibrated = true
            }
        }
        if (anyCalibrated) {
            lastRatioCalibTs = now
        }
    }

    private suspend fun refreshTwelveDataUsStocksIfNeeded(now: Long): Map<String, LivePrice> {
        val ttl = if (isUsMarketOpenNow()) getTdUsOpenTtlMs() else getTdUsClosedTtlMs()
        if (now - tdUsLastFetchTs < ttl && tdUsStockCache.isNotEmpty()) {
            return tdUsStockCache
        }
        return tdMutex.withLock {
            val lockedNow = System.currentTimeMillis()
            val lockedTtl = if (isUsMarketOpenNow()) getTdUsOpenTtlMs() else getTdUsClosedTtlMs()
            if (lockedNow - tdUsLastFetchTs < lockedTtl && tdUsStockCache.isNotEmpty()) {
                return@withLock tdUsStockCache
            }

            val fresh = fetchTwelveDataBatch(US_STOCKS, 600000L, lockedNow)
            if (fresh.isNotEmpty()) {
                tdUsStockCache = fresh
                tdUsLastFetchTs = lockedNow
            }
            tdUsStockCache
        }
    }

    private suspend fun refreshTwelveDataUsIndicesIfNeeded(now: Long): Map<String, LivePrice> {
        val ttl = if (isUsMarketOpenNow()) getTdUsOpenTtlMs() else getTdUsClosedTtlMs()
        if (now - tdUsIndexLastFetchTs < ttl && tdUsIndexCache.isNotEmpty()) {
            return tdUsIndexCache
        }
        return tdMutex.withLock {
            val lockedNow = System.currentTimeMillis()
            val lockedTtl = if (isUsMarketOpenNow()) getTdUsOpenTtlMs() else getTdUsClosedTtlMs()
            if (lockedNow - tdUsIndexLastFetchTs < lockedTtl && tdUsIndexCache.isNotEmpty()) {
                return@withLock tdUsIndexCache
            }

            val etfQuotes = fetchTwelveDataBatch(US_INDEX_ETFS, 660000L, lockedNow)
            if (etfQuotes.isNotEmpty()) {
                calibrateCashToEtfRatiosIfNeeded(etfQuotes, lockedNow)
                val out = LinkedHashMap<String, LivePrice>()
                // Expose ETFs themselves (SPY, QQQ, DIA, VIXY)
                etfQuotes.forEach { (sym, lp) -> out[sym] = lp }

                // Project Twelve Data ETF quotes onto exact US Cash Index scales (SPX, NASDAQ, NDX, DJI, VIX)
                fun project(cashSym: String, aliases: List<String>, etfSym: String, tokenBase: Long) {
                    val etf = etfQuotes[etfSym] ?: return
                    val ratio = cashToEtfRatios[cashSym] ?: return
                    val cashLtp = roundTo(etf.ltp * ratio, 2)
                    val cashChg = roundTo(etf.change * ratio, 2)
                    aliases.forEachIndexed { idx, alias ->
                        out[alias.uppercase()] = LivePrice(
                            instrumentToken = tokenBase + idx,
                            symbol = alias,
                            ltp = cashLtp,
                            change = cashChg,
                            changePercent = etf.changePercent,
                            timestamp = etf.timestamp
                        )
                    }
                }

                project("SPX", listOf("SPX", "S&P 500"), "SPY", 650000L)
                project("NASDAQ", listOf("NASDAQ"), "QQQ", 650010L)
                project("NDX", listOf("NDX", "NASDAQ 100"), "QQQ", 650020L)
                project("DJI", listOf("DJI", "DOW JONES"), "DIA", 650030L)
                project("VIX", listOf("VIX"), "VIXY", 650040L)

                tdUsIndexCache = out
                tdUsIndexLastFetchTs = lockedNow
            }
            tdUsIndexCache
        }
    }

    // ─── 1. Unified /live-prices (All Markets: India, USA, UAE, Crypto, Forex, Commodities) ─
    suspend fun getAllLivePrices(): List<LivePrice> {
        val now = System.currentTimeMillis()
        val cached = livePricesCache
        if (cached != null && now - livePricesCacheTs < LIVE_PRICES_CACHE_TTL_MS) {
            return cached
        }

        return livePricesMutex.withLock {
            val lockedNow = System.currentTimeMillis()
            val recheck = livePricesCache
            if (recheck != null && lockedNow - livePricesCacheTs < LIVE_PRICES_CACHE_TTL_MS) {
                return@withLock recheck
            }

            val pricesMap = ConcurrentHashMap<String, LivePrice>()

            // Layer 0: Live Zerodha Kite WebSocket tickCache (highest priority for India when connected)
            tickCache.values.forEach { lp ->
                if (lp.ltp > 0.0) {
                    pricesMap[lp.symbol.uppercase()] = lp
                }
            }

            // Layer 1: Live Binance Crypto (from BinanceClient background refresh)
            CRYPTO_LIST.forEachIndexed { idx, sym ->
                val price = BinanceClient.latestPrices[sym] ?: BinanceClient.latestPrices["${sym}USDT"]
                if (price != null && price > 0.0) {
                    val chg = BinanceClient.latestChanges[sym] ?: BinanceClient.latestChanges["${sym}USDT"] ?: 0.0
                    val pct = BinanceClient.latestChangePcts[sym] ?: BinanceClient.latestChangePcts["${sym}USDT"] ?: 0.0
                    val dec = when {
                        price < 0.01 -> 8
                        price < 2.0 -> 4
                        price < 20.0 -> 3
                        else -> 2
                    }
                    val lp = LivePrice(
                        instrumentToken = 400000L + idx,
                        symbol = sym,
                        ltp = roundTo(price, dec),
                        change = roundTo(chg, dec),
                        changePercent = roundTo(pct, 2),
                        timestamp = lockedNow
                    )
                    pricesMap[sym] = lp
                    pricesMap["${sym}USDT"] = lp.copy(symbol = "${sym}USDT")
                }
            }

            // Deduplicate Yahoo fetches across identical tickers (US indices come from Twelve Data when populated)
            val uniqueYahooTickers = LinkedHashSet<String>().apply {
                addAll(INDIAN_YAHOO_MAP.values)
                if (tdUsIndexCache.isEmpty()) addAll(US_INDEX_YAHOO_MAP.values)
                addAll(UAE_YAHOO_MAP.values)
                addAll(COMMODITIES_FOREX_YAHOO_MAP.values)
            }

            coroutineScope {
                // Parallel Twelve Data US 7 stocks + 4 US Index ETFs (staggered >= 65s apart, <= 750/day)
                val tdStocksDeferred = async(Dispatchers.IO) { refreshTwelveDataUsStocksIfNeeded(lockedNow) }
                val tdIndicesDeferred = async(Dispatchers.IO) { refreshTwelveDataUsIndicesIfNeeded(lockedNow) }

                // Parallel Yahoo Finance fetches (free, 0 TD credits)
                val yahooDeferreds = uniqueYahooTickers.map { ticker ->
                    async(Dispatchers.IO) {
                        val dec = if (ticker.endsWith("=X")) 4 else 2
                        ticker to fetchYahooChartQuote(ticker, dec)
                    }
                }

                val tdUsStocks = tdStocksDeferred.await()
                val tdUsIndices = tdIndicesDeferred.await()
                val yahooResults = yahooDeferreds.awaitAll().toMap()

                // Apply India Yahoo (only if Kite WS tick not already fresh)
                var tokenIdx = 0L
                INDIAN_YAHOO_MAP.forEach { (sym, ySym) ->
                    val q = yahooResults[ySym]
                    if (q != null && !pricesMap.containsKey(sym.uppercase())) {
                        pricesMap[sym.uppercase()] = LivePrice(100000L + tokenIdx, sym, q.ltp, q.change, q.changePercent, q.timestampMs)
                    }
                    tokenIdx++
                }

                // Apply US Core Indices (Twelve Data primary — 7m open / 90m closed; Yahoo fallback only if TD cache empty)
                if (tdUsIndices.isNotEmpty()) {
                    tdUsIndices.forEach { (k, lp) -> pricesMap[k] = lp }
                } else {
                    tokenIdx = 0L
                    US_INDEX_YAHOO_MAP.forEach { (sym, ySym) ->
                        val q = yahooResults[ySym]
                        if (q != null) {
                            pricesMap[sym.uppercase()] = LivePrice(650000L + tokenIdx, sym, q.ltp, q.change, q.changePercent, q.timestampMs)
                        }
                        tokenIdx++
                    }
                }

                // Apply US 7 Stocks (Twelve Data cache, Yahoo fallback for any missing)
                val missingUs = mutableListOf<Pair<Int, String>>()
                US_STOCKS.forEachIndexed { idx, sym ->
                    val td = tdUsStocks[sym]
                    if (td != null) {
                        pricesMap[sym] = td
                    } else {
                        missingUs.add(idx to sym)
                    }
                }
                if (missingUs.isNotEmpty()) {
                    missingUs.map { (idx, sym) ->
                        async(Dispatchers.IO) {
                            val q = fetchYahooChartQuote(sym, 2)
                            if (q != null) {
                                pricesMap[sym] = LivePrice(600000L + idx, sym, q.ltp, q.change, q.changePercent, q.timestampMs)
                            }
                        }
                    }.awaitAll()
                }

                // Apply UAE Stocks & Indices (Yahoo, 0 TD credits)
                tokenIdx = 0L
                UAE_YAHOO_MAP.forEach { (sym, ySym) ->
                    val q = yahooResults[ySym]
                    if (q != null) {
                        pricesMap[sym.uppercase()] = LivePrice(700000L + tokenIdx, sym, q.ltp, q.change, q.changePercent, q.timestampMs)
                    }
                    tokenIdx++
                }

                // Apply Forex & Commodities (Yahoo, 0 TD credits)
                tokenIdx = 0L
                COMMODITIES_FOREX_YAHOO_MAP.forEach { (sym, ySym) ->
                    val q = yahooResults[ySym]
                    if (q != null) {
                        val dec = if (ySym.endsWith("=X") && q.ltp < 2.0) 4 else 2
                        pricesMap[sym.uppercase()] = LivePrice(
                            500000L + tokenIdx,
                            sym,
                            roundTo(q.ltp, dec),
                            roundTo(q.change, dec),
                            q.changePercent,
                            q.timestampMs
                        )
                    }
                    tokenIdx++
                }
            }

            val result = pricesMap.values.toList()
            livePricesCache = result
            livePricesCacheTs = lockedNow
            result
        }
    }

    // ─── 2. Unified /macro-data (Yahoo Finance, 0 Twelve Data credits) ───────
    suspend fun getLiveMacroData(): List<MacroItemDto> {
        val now = System.currentTimeMillis()
        val cached = macroCache
        if (cached != null && now - macroCacheTs < MACRO_CACHE_TTL_MS) {
            return cached
        }

        val uniqueTickers = MACRO_YAHOO_MAP.values.toSet()
        val quotes = coroutineScope {
            uniqueTickers.map { ticker ->
                async(Dispatchers.IO) {
                    val dec = if (ticker.endsWith("=X")) 4 else 2
                    ticker to fetchYahooChartQuote(ticker, dec)
                }
            }.awaitAll().toMap()
        }

        val items = MACRO_YAHOO_MAP.mapNotNull { (sym, ySym) ->
            val q = quotes[ySym] ?: return@mapNotNull null
            val isForex = ySym.endsWith("=X")
            val isPercent = sym == "US10Y"
            val dec = if (isForex && q.ltp < 2.0) 4 else 2
            val formatted = if (isPercent) String.format("%.2f%%", q.ltp) else String.format("%.${dec}f", q.ltp)
            MacroItemDto(
                symbol = sym,
                value = formatted,
                change = roundTo(q.change, dec),
                changePercent = q.changePercent
            )
        }

        if (items.isNotEmpty()) {
            macroCache = items
            macroCacheTs = now
            return items
        }
        return cached ?: emptyList()
    }

    // ─── 3. Unified /quote?symbol=&market= (All Markets, 0 TD credits) ───────
    fun getUnifiedQuote(rawSymbol: String, marketHint: String? = null): LivePrice {
        val cleanUpper = rawSymbol.trim().uppercase()
        val cleanKey = cleanUpper.replace(" ", "").replace("/", "")
        val market = (marketHint ?: "").trim().uppercase()
        val cacheKey = "$market:$cleanUpper"
        val now = System.currentTimeMillis()

        singleQuoteCache[cacheKey]?.let { (ts, lp) ->
            if (now - ts < QUOTE_CACHE_TTL_MS) return lp
        }

        // 1. Check livePricesCache first for instant sub-1ms hit
        livePricesCache?.firstOrNull { it.symbol.equals(cleanUpper, ignoreCase = true) }?.let { hit ->
            if (hit.ltp > 0.0) {
                singleQuoteCache[cacheKey] = now to hit
                return hit
            }
        }

        // 2. Forex / Commodities
        val cfYahoo = COMMODITIES_FOREX_YAHOO_MAP[cleanUpper] ?: COMMODITIES_FOREX_YAHOO_MAP[cleanKey]
        if (cfYahoo != null) {
            val dec = if (cfYahoo.endsWith("=X")) 4 else 2
            fetchYahooChartQuote(cfYahoo, dec)?.let { q ->
                val lp = LivePrice(999100L, cleanUpper, q.ltp, q.change, q.changePercent, q.timestampMs)
                singleQuoteCache[cacheKey] = now to lp
                return lp
            }
        }

        // 3. Crypto (BinanceClient)
        val cryptoKey = cleanKey.removeSuffix("USDT").removeSuffix("USD")
        val cryptoPrice = BinanceClient.latestPrices[cryptoKey] ?: BinanceClient.latestPrices["${cryptoKey}USDT"]
        if (cryptoPrice != null && cryptoPrice > 0.0 && (market == "CRYPTO" || CRYPTO_LIST.contains(cryptoKey))) {
            val chg = BinanceClient.latestChanges[cryptoKey] ?: 0.0
            val pct = BinanceClient.latestChangePcts[cryptoKey] ?: 0.0
            val lp = LivePrice(999200L, cleanUpper, cryptoPrice, chg, pct, now)
            singleQuoteCache[cacheKey] = now to lp
            return lp
        }

        // 4. USA Equities & Indices
        if (market == "USA" || US_KNOWN_SYMBOLS.contains(cleanUpper) || US_KNOWN_SYMBOLS.contains(cleanKey)) {
            val usTicker = US_INDEX_YAHOO_MAP[cleanUpper] ?: US_INDEX_YAHOO_MAP[cleanKey] ?: cleanUpper
            fetchYahooChartQuote(usTicker, 2)?.let { q ->
                val lp = LivePrice(999310L, cleanUpper, q.ltp, q.change, q.changePercent, q.timestampMs)
                singleQuoteCache[cacheKey] = now to lp
                return lp
            }
            return LivePrice(999399L, cleanUpper, 0.0, 0.0, 0.0, now)
        }

        // 5. UAE Equities & Indices
        val uaeTicker = UAE_YAHOO_MAP[cleanUpper] ?: UAE_YAHOO_MAP[cleanKey]
        if (uaeTicker != null || market == "UAE") {
            val target = uaeTicker ?: if (cleanUpper.endsWith(".AE")) cleanUpper else "$cleanUpper.AE"
            fetchYahooChartQuote(target, 2)?.let { q ->
                val lp = LivePrice(999500L, cleanUpper, q.ltp, q.change, q.changePercent, q.timestampMs)
                singleQuoteCache[cacheKey] = now to lp
                return lp
            }
            return LivePrice(999599L, cleanUpper, 0.0, 0.0, 0.0, now)
        }

        // 6. India Equities & Indices (Yahoo .NS)
        val indianTicker = INDIAN_YAHOO_MAP[cleanUpper] ?: INDIAN_YAHOO_MAP[cleanKey]
            ?: if (cleanUpper.endsWith(".NS") || cleanUpper.endsWith(".BO")) cleanUpper else "$cleanUpper.NS"
        fetchYahooChartQuote(indianTicker, 2)?.let { q ->
            val lp = LivePrice(999600L, cleanUpper, q.ltp, q.change, q.changePercent, q.timestampMs)
            singleQuoteCache[cacheKey] = now to lp
            return lp
        }

        return LivePrice(999999L, cleanUpper, 0.0, 0.0, 0.0, now)
    }
}
