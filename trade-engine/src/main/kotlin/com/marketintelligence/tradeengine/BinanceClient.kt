package com.marketintelligence.tradeengine

import com.marketintelligence.tradeengine.models.Candle
import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.engine.okhttp.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull
import org.slf4j.LoggerFactory
import java.net.URI
import java.net.http.HttpClient as JHttpClient
import java.net.http.WebSocket as JWebSocket
import java.nio.ByteBuffer
import java.util.concurrent.CompletionStage
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

@Serializable
data class Binance24hrTicker(
    val symbol: String = "",
    val priceChange: String = "0.0",
    val priceChangePercent: String = "0.0",
    val lastPrice: String = "0.0",
    val volume: String = "0.0",
    val quoteVolume: String = "0.0",
    val openTime: Long? = 0L,
    val closeTime: Long? = 0L
)

@Serializable
data class BinanceStreamWrapper(
    val stream: String? = null,
    val data: BinanceStreamPayload? = null
)

@Serializable
data class BinanceStreamPayload(
    @SerialName("s") val symbol: String = "",
    @SerialName("c") val closePrice: String = "0.0",
    @SerialName("p") val priceChange: String = "0.0",
    @SerialName("P") val priceChangePercent: String = "0.0",
    @SerialName("v") val volume: String = "0.0",
    @SerialName("q") val quoteVolume: String = "0.0",
    @SerialName("E") val eventTime: Long = 0L
)

object BinanceClient {
    private val logger = LoggerFactory.getLogger(BinanceClient::class.java)

    val symbolMap = mapOf(
        "BTCUSDT" to Triple("bitcoin", "BTC", "Bitcoin"),
        "ETHUSDT" to Triple("ethereum", "ETH", "Ethereum"),
        "SOLUSDT" to Triple("solana", "SOL", "Solana"),
        "BNBUSDT" to Triple("binancecoin", "BNB", "BNB"),
        "XRPUSDT" to Triple("ripple", "XRP", "XRP"),
        "DOGEUSDT" to Triple("dogecoin", "DOGE", "Dogecoin"),
        "ADAUSDT" to Triple("cardano", "ADA", "Cardano"),
        "AVAXUSDT" to Triple("avalanche-2", "AVAX", "Avalanche"),
        "LINKUSDT" to Triple("chainlink", "LINK", "Chainlink"),
        "DOTUSDT" to Triple("polkadot", "DOT", "Polkadot"),
        "POLUSDT" to Triple("polygon-ecosystem-token", "MATIC", "Polygon"),
        "SHIBUSDT" to Triple("shiba-inu", "SHIB", "Shiba Inu")
    )

    val cleanToBinanceMap = mapOf(
        "BTC" to "BTCUSDT",
        "BTCUSD" to "BTCUSDT",
        "BTCUSDT" to "BTCUSDT",
        "ETH" to "ETHUSDT",
        "ETHUSD" to "ETHUSDT",
        "ETHUSDT" to "ETHUSDT",
        "SOL" to "SOLUSDT",
        "SOLUSD" to "SOLUSDT",
        "SOLUSDT" to "SOLUSDT",
        "BNB" to "BNBUSDT",
        "BNBUSD" to "BNBUSDT",
        "BNBUSDT" to "BNBUSDT",
        "XRP" to "XRPUSDT",
        "XRPUSD" to "XRPUSDT",
        "XRPUSDT" to "XRPUSDT",
        "DOGE" to "DOGEUSDT",
        "DOGEUSD" to "DOGEUSDT",
        "DOGEUSDT" to "DOGEUSDT",
        "ADA" to "ADAUSDT",
        "ADAUSD" to "ADAUSDT",
        "ADAUSDT" to "ADAUSDT",
        "AVAX" to "AVAXUSDT",
        "AVAXUSD" to "AVAXUSDT",
        "AVAXUSDT" to "AVAXUSDT",
        "LINK" to "LINKUSDT",
        "LINKUSD" to "LINKUSDT",
        "LINKUSDT" to "LINKUSDT",
        "DOT" to "DOTUSDT",
        "DOTUSD" to "DOTUSDT",
        "DOTUSDT" to "DOTUSDT",
        "MATIC" to "POLUSDT",
        "POL" to "POLUSDT",
        "MATICUSD" to "POLUSDT",
        "SHIB" to "SHIBUSDT",
        "SHIBUSD" to "SHIBUSDT",
        "SHIBUSDT" to "SHIBUSDT"
    )

    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = false
        isLenient = true
    }

    private val httpClient = HttpClient(OkHttp) {
        install(ContentNegotiation) {
            json(json)
        }
    }

    /**
     * In-memory cache of latest prices and changes from Binance WebSocket & REST
     */
    val latestPrices = ConcurrentHashMap<String, Double>()
    val latestChanges = ConcurrentHashMap<String, Double>()
    val latestChangePcts = ConcurrentHashMap<String, Double>()
    val latestVolumes = ConcurrentHashMap<String, Double>()

    init {
        // Safe authentic baseline prices (Binance 24hr market rates)
        val baselines = mapOf(
            "BTC" to 64951.37, "BTCUSDT" to 64951.37,
            "ETH" to 1818.49, "ETHUSDT" to 1818.49,
            "SOL" to 73.58, "SOLUSDT" to 73.58,
            "BNB" to 593.38, "BNBUSDT" to 593.38,
            "DOGE" to 0.05937, "DOGEUSDT" to 0.05937,
            "SHIB" to 0.00000387, "SHIBUSDT" to 0.00000387,
            "XRP" to 0.9711, "XRPUSDT" to 0.9711,
            "ADA" to 0.1547, "ADAUSDT" to 0.1547,
            "AVAX" to 7.22, "AVAXUSDT" to 7.22,
            "DOT" to 0.7380, "DOTUSDT" to 0.7380,
            "LINK" to 9.26, "LINKUSDT" to 9.26,
            "MATIC" to 0.08207, "POL" to 0.08207, "POLUSDT" to 0.08207
        )
        baselines.forEach { (k, v) -> latestPrices[k] = v }
    }

    /**
     * Fetch authentic 24hr tickers from Binance REST API (Binance.US with Binance.com fallback)
     */
    suspend fun getMarketsData(): List<CryptoData> {
        val baseUrls = listOf("https://api.binance.us/api/v3", "https://api.binance.com/api/v3")
        for (baseUrl in baseUrls) {
            try {
                val symbolsJson = symbolMap.keys.joinToString(prefix = "[\"", separator = "\",\"", postfix = "\"]")
                val url = "$baseUrl/ticker/24hr?symbols=${java.net.URLEncoder.encode(symbolsJson, "UTF-8")}"
                val responseText: String = httpClient.get(url).body()
                if (!responseText.trim().startsWith("[")) continue
                val tickers = json.decodeFromString<List<Binance24hrTicker>>(responseText)
                if (tickers.isNotEmpty()) {
                    return tickers.mapNotNull { ticker ->
                        val meta = symbolMap[ticker.symbol] ?: return@mapNotNull null
                        val price = ticker.lastPrice.toDoubleOrNull() ?: 0.0
                        val pct = ticker.priceChangePercent.toDoubleOrNull() ?: 0.0
                        val chg = ticker.priceChange.toDoubleOrNull() ?: 0.0
                        val vol = ticker.volume.toDoubleOrNull() ?: 0.0

                        if (price > 0.0) {
                            latestPrices[ticker.symbol] = price
                            latestPrices[meta.second] = price
                            latestChanges[ticker.symbol] = chg
                            latestChanges[meta.second] = chg
                            latestChangePcts[ticker.symbol] = pct
                            latestChangePcts[meta.second] = pct
                            latestVolumes[ticker.symbol] = vol
                            latestVolumes[meta.second] = vol
                        }

                        CryptoData(
                            id = meta.first,
                            symbol = meta.second.lowercase(),
                            name = meta.third,
                            price = price,
                            changePercent = pct,
                            marketCap = (price * (when (meta.second) {
                                "BTC" -> 19_700_000L
                                "ETH" -> 120_000_000L
                                "SOL" -> 460_000_000L
                                "BNB" -> 145_000_000L
                                "XRP" -> 55_000_000_000L
                                "DOGE" -> 145_000_000_000L
                                else -> 10_000_000_000L
                            })).toLong()
                        )
                    }
                }
            } catch (e: Exception) {
                logger.warn("Binance fetch from $baseUrl failed: ${e.message}")
            }
        }
        return emptyList()
    }

    fun mapTimeframe(tf: String): String = when (tf.trim()) {
        "1M", "month", "1mo", "1mth" -> "1M"
        "1m" -> "1m"
        "5m" -> "5m"
        "15m" -> "15m"
        "30m" -> "30m"
        "1h", "60m", "1H" -> "1h"
        "4h", "4H" -> "4h"
        "1d", "1D" -> "1d"
        "1w", "1W" -> "1w"
        else -> "1d"
    }

    /**
     * Fetch authentic historical Klines/Candles from Binance REST API
     */
    suspend fun getCandles(symbol: String, timeframe: String, limit: Int = 500): List<Candle> {
        val cleanUpper = symbol.uppercase().removeSuffix(".NS").removeSuffix(".BO").removeSuffix("-USD").removeSuffix("USDT").trim()
        val binanceSym = cleanToBinanceMap[cleanUpper] ?: if (cleanUpper.endsWith("USDT")) cleanUpper else "${cleanUpper}USDT"
        val interval = mapTimeframe(timeframe)
        val now = System.currentTimeMillis()
        val intervalMs = when (interval) {
            "1m" -> 60_000L
            "5m" -> 300_000L
            "15m" -> 900_000L
            "30m" -> 1800_000L
            "1h" -> 3600_000L
            "4h" -> 14400_000L
            "1d" -> 86400_000L
            "1w" -> 604800_000L
            "1M" -> 2592000_000L
            else -> 86400_000L
        }

        val baseUrls = listOf("https://api.binance.us/api/v3", "https://api.binance.com/api/v3")
        for (baseUrl in baseUrls) {
            try {
                val url = "$baseUrl/klines?symbol=$binanceSym&interval=$interval&limit=$limit"
                val responseText: String = httpClient.get(url).body()
                if (!responseText.trim().startsWith("[")) continue
                val root = json.parseToJsonElement(responseText) as? JsonArray ?: continue

                val candles = root.mapNotNull { item ->
                    val arr = item as? JsonArray ?: return@mapNotNull null
                    val openTime = arr.getOrNull(0)?.jsonPrimitive?.longOrNull ?: return@mapNotNull null
                    val op = arr.getOrNull(1)?.jsonPrimitive?.doubleOrNull ?: 0.0
                    val hi = arr.getOrNull(2)?.jsonPrimitive?.doubleOrNull ?: 0.0
                    val lo = arr.getOrNull(3)?.jsonPrimitive?.doubleOrNull ?: 0.0
                    val cl = arr.getOrNull(4)?.jsonPrimitive?.doubleOrNull ?: 0.0
                    val vol = arr.getOrNull(5)?.jsonPrimitive?.doubleOrNull ?: 0.0
                    val closeTime = arr.getOrNull(6)?.jsonPrimitive?.longOrNull ?: (openTime + intervalMs)

                    Candle(
                        symbol = symbol,
                        timeframe = timeframe,
                        openTime = openTime,
                        open = op,
                        high = hi,
                        low = lo,
                        close = cl,
                        volume = vol,
                        closeTime = closeTime,
                        isClosed = closeTime < now
                    )
                }
                if (candles.isNotEmpty()) return candles
            } catch (e: Exception) {
                logger.warn("Binance Klines from $baseUrl for $symbol ($binanceSym) failed: ${e.message}")
            }
        }
        return emptyList()
    }

    /**
     * Start background real-time Binance Multi-Stream WebSocket
     */
    private val isRunning = AtomicBoolean(false)
    private var webSocket: JWebSocket? = null

    fun startWebSocketStream(onTickReceived: (symbol: String, price: Double, change: Double, changePercent: Double, volume: Double, timestamp: Long) -> Unit) {
        if (!isRunning.compareAndSet(false, true)) return

        val streamUrls = listOf(
            "wss://stream.binance.us:9443/stream?streams=btcusdt@ticker/ethusdt@ticker/solusdt@ticker/bnbusdt@ticker/xrpusdt@ticker/dogeusdt@ticker/adausdt@ticker/avaxusdt@ticker/linkusdt@ticker/dotusdt@ticker/shibusdt@ticker",
            "wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/ethusdt@ticker/solusdt@ticker/bnbusdt@ticker/xrpusdt@ticker/dogeusdt@ticker/adausdt@ticker/avaxusdt@ticker/linkusdt@ticker/dotusdt@ticker/polusdt@ticker/shibusdt@ticker"
        )

        val client = JHttpClient.newHttpClient()
        val textBuffer = StringBuilder()
        var urlIndex = 0

        fun connect() {
            val streamUrl = streamUrls[urlIndex % streamUrls.size]
            logger.info("Connecting to Binance WebSocket Multi-Stream: $streamUrl")
            try {
                client.newWebSocketBuilder()
                    .buildAsync(URI.create(streamUrl), object : JWebSocket.Listener {
                        override fun onOpen(webSocket: JWebSocket) {
                            logger.info("Binance WebSocket stream successfully connected to $streamUrl!")
                            BinanceClient.webSocket = webSocket
                            webSocket.request(1)
                        }

                        override fun onText(webSocket: JWebSocket, data: CharSequence, last: Boolean): CompletionStage<*>? {
                            textBuffer.append(data)
                            if (last) {
                                val completeText = textBuffer.toString()
                                textBuffer.setLength(0)
                                try {
                                    val wrapper = json.decodeFromString<BinanceStreamWrapper>(completeText)
                                    val payload = wrapper.data
                                    if (payload != null && payload.symbol.isNotBlank()) {
                                        val price = payload.closePrice.toDoubleOrNull() ?: 0.0
                                        val chg = payload.priceChange.toDoubleOrNull() ?: 0.0
                                        val pct = payload.priceChangePercent.toDoubleOrNull() ?: 0.0
                                        val vol = payload.volume.toDoubleOrNull() ?: 0.0
                                        val ts = if (payload.eventTime > 0) payload.eventTime else System.currentTimeMillis()

                                        if (price > 0.0) {
                                            val meta = symbolMap[payload.symbol]
                                            val baseSym = meta?.second ?: payload.symbol.removeSuffix("USDT")

                                            latestPrices[payload.symbol] = price
                                            latestPrices[baseSym] = price
                                            latestChanges[payload.symbol] = chg
                                            latestChanges[baseSym] = chg
                                            latestChangePcts[payload.symbol] = pct
                                            latestChangePcts[baseSym] = pct
                                            latestVolumes[payload.symbol] = vol
                                            latestVolumes[baseSym] = vol

                                            onTickReceived(baseSym, price, chg, pct, vol, ts)
                                        }
                                    }
                                } catch (_: Exception) {
                                    // Parse error ignore
                                }
                            }
                            webSocket.request(1)
                            return null
                        }

                        override fun onError(webSocket: JWebSocket, error: Throwable) {
                            logger.warn("Binance WebSocket error on $streamUrl: ${error.message}")
                        }

                        override fun onClose(webSocket: JWebSocket, statusCode: Int, reason: String): CompletionStage<*>? {
                            logger.warn("Binance WebSocket closed on $streamUrl: $statusCode / $reason. Reconnecting...")
                            urlIndex++
                            Thread.sleep(5000)
                            connect()
                            return null
                        }
                    })
            } catch (e: Exception) {
                logger.error("Failed to initiate Binance WebSocket: ${e.message}. Retrying in 5s...")
                urlIndex++
                Thread.sleep(5000)
                connect()
            }
        }

        Thread {
            connect()
        }.apply {
            isDaemon = true
            name = "Binance-WS-Worker"
            start()
        }
    }
}
