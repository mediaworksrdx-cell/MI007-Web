// ═══════════════════════════════════════════════════════════════════════════
// MARKET INTELLIGENCE AI (MI-007) — ORDER FLOW FOOTPRINT CANVAS RENDERER
// ═══════════════════════════════════════════════════════════════════════════
// High-performance HTML5 Canvas renderer for:
// - Multi-LOD Footprint (Bid x Ask text, split volume profile, delta heatmap)
// - Point of Control (POC) & Configurable Value Area (VAH / VAL) Highlights
// - Diagonal Buy / Sell Imbalance Highlighting (Pill markers)
// - Passive Absorption Target Halos & Exhaustion Extreme Markers
// - Stacked Imbalance & Absorption Order Flow Zones with Retest tracking
// - Delta Summary Footers (Total Volume, Bar Delta, Min/Max Delta, Cumulative Delta + Session Resets)
// - Order Flow Signal Badges with Target & Invalidation lines
// - Data Source Integrity Watermark (Verified L2 vs Inferred Microstructure)
// ═══════════════════════════════════════════════════════════════════════════

import { Candle } from '../types';
import {
  CandleFootprint,
  OrderFlowConfig,
  OrderFlowSignal,
  PriceLevelFootprint,
  StackedImbalanceZone,
} from './types';

export interface OrderFlowRenderOptions {
  ctx: CanvasRenderingContext2D;
  candles: Candle[];
  footprints: CandleFootprint[];
  activeZones: StackedImbalanceZone[];
  signals: OrderFlowSignal[];
  config: OrderFlowConfig;
  priceToY: (price: number) => number;
  safeStart: number;
  safeEnd: number;
  startIdx: number;
  candleW: number;
  chartW: number;
  chartH: number;
  dpr: number;
  isDark: boolean;
  tickSize: number;
}

// ── Number Formatter Utility ───────────────────────────────────────────────

export function formatVol(n: number, compact = false): string {
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(compact || n >= 10_000 ? 0 : 1) + 'k';
  if (compact && n >= 100) return Math.round(n).toString();
  return Math.round(n).toString();
}

export function formatDelta(n: number, compact = false): string {
  const sign = n > 0 ? '+' : '';
  if (Math.abs(n) >= 1_000_000) return sign + (n / 1_000_000).toFixed(1) + 'M';
  if (Math.abs(n) >= 1_000) return sign + (n / 1_000).toFixed(compact || n >= 10_000 ? 0 : 1) + 'k';
  return sign + Math.round(n).toString();
}

// ── Master Footprint Render Function ──────────────────────────────────────

export function renderOrderFlowFootprint(options: OrderFlowRenderOptions): void {
  const {
    ctx,
    candles,
    footprints,
    activeZones,
    signals,
    config,
    priceToY,
    safeStart,
    safeEnd,
    startIdx,
    candleW,
    chartW,
    chartH,
    dpr,
    isDark,
    tickSize,
  } = options;

  if (!config.enabled || !footprints || footprints.length === 0) return;

  ctx.save();

  // Determine Level of Detail (LOD) based on horizontal candle width and selected viewMode
  // Strict width guards prevent Bid x Ask / Delta numbers from EVER colliding across neighboring candles
  const effectiveW = candleW / dpr;
  const viewMode = config.viewMode || 'BID_ASK';
  const showBidAskText = viewMode === 'BID_ASK' && effectiveW >= 46;
  const showDeltaText =
    (viewMode === 'DELTA' && effectiveW >= 24) ||
    (viewMode === 'BID_ASK' && !showBidAskText && effectiveW >= 26);
  const showSplitBars =
    (viewMode === 'PROFILE' && effectiveW >= 10) ||
    (!showBidAskText && !showDeltaText && effectiveW >= 10);

  // High-contrast institutional palette (crisp readability in both Light & Dark themes)
  const cellPlateBg = isDark ? 'rgba(15, 23, 42, 0.82)' : 'rgba(255, 255, 255, 0.90)';
  const cellPlateBorder = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.12)';
  const buyImbalanceBg = isDark ? 'rgba(16, 185, 129, 0.34)' : 'rgba(16, 185, 129, 0.24)';
  const buyImbalanceText = isDark ? '#6EE7B7' : '#065F46';
  const sellImbalanceBg = isDark ? 'rgba(239, 68, 68, 0.34)' : 'rgba(239, 68, 68, 0.22)';
  const sellImbalanceText = isDark ? '#FCA5A5' : '#991B1B';

  const neutralBidText = isDark ? '#F87171' : '#B91C1C';
  const neutralAskText = isDark ? '#34D399' : '#047857';

  const pocBorder = '#D97706'; // Crisp Institutional Amber
  const pocBg = isDark ? 'rgba(245, 158, 11, 0.26)' : 'rgba(245, 158, 11, 0.22)';
  const valueAreaTint = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.045)';

  // Reserve bottom strip when Delta Summary is active so footprint candles never clash with the footer
  const footerH = config.showDeltaSummary ? 52 * dpr : 0;
  const maxBodyY = chartH - footerH - 2 * dpr;

  // ── 1. Render Order Flow Zones (Stacked Imbalances) ────────
  const shouldShowZones = config.showStackedImbalances ?? config.showOrderFlowZones;
  if (shouldShowZones && activeZones.length > 0) {
    for (const zone of activeZones) {
      if (zone.endIndex < safeStart || zone.startIndex >= safeEnd) continue;

      const zStartLi = Math.max(0, zone.startIndex - startIdx);
      const zEndLi = Math.min(safeEnd - startIdx, zone.endIndex - startIdx);

      const x1 = zStartLi * candleW;
      const x2 = (zEndLi + 1) * candleW;
      const yTop = priceToY(zone.topPrice);
      const yBottom = priceToY(zone.bottomPrice);

      const zoneH = Math.max(2 * dpr, Math.abs(yBottom - yTop));
      const zoneY = Math.min(yTop, yBottom);

      const fillCol = zone.isBuy
        ? zone.isMitigated
          ? isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.06)'
          : isDark ? 'rgba(16, 185, 129, 0.20)' : 'rgba(16, 185, 129, 0.16)'
        : zone.isMitigated
          ? isDark ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.06)'
          : isDark ? 'rgba(239, 68, 68, 0.20)' : 'rgba(239, 68, 68, 0.16)';

      const borderCol = zone.isBuy
        ? zone.isMitigated ? 'rgba(16, 185, 129, 0.35)' : '#10B981'
        : zone.isMitigated ? 'rgba(239, 68, 68, 0.35)' : '#EF4444';

      ctx.fillStyle = fillCol;
      ctx.fillRect(x1, zoneY, x2 - x1, zoneH);

      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1 * dpr;
      if (zone.isMitigated) {
        ctx.setLineDash([3 * dpr, 3 * dpr]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.strokeRect(x1, zoneY, x2 - x1, zoneH);
      ctx.setLineDash([]);

      // Zone Label
      if (x2 - x1 > 40 * dpr && zoneH >= 10 * dpr) {
        ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = borderCol;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const labelText = zone.isBuy
          ? `BUY IMBALANCE (${zone.levelCount})`
          : `SELL IMBALANCE (${zone.levelCount})`;
        ctx.fillText(labelText, x1 + 4 * dpr, zoneY + 2 * dpr);
      }
    }
  }

  // ── 2. Render Footprint Candles ──────────────────────────────────────────
  for (let i = safeStart; i < safeEnd; i++) {
    const fp = footprints[i];
    if (!fp) continue;

    const li = i - startIdx;
    const barLeft = li * candleW;
    const barPad = Math.max(1.5 * dpr, Math.min(3 * dpr, candleW * 0.08));
    const spineW = effectiveW >= 18 ? 3 * dpr : 0;
    const cellLeft = barLeft + barPad + spineW;
    const barBodyW = Math.max(2 * dpr, candleW - barPad * 2 - spineW);
    const barMidX = cellLeft + barBodyW / 2;

    // A. Render Candle High/Low Wicks & Left Open–Close Candle Spine (ExoCharts / TradingView Footprint style)
    const yHigh = Math.min(maxBodyY, priceToY(fp.high));
    const yLow = Math.min(maxBodyY, priceToY(fp.low));
    const yOpen = Math.min(maxBodyY, priceToY(fp.open));
    const yClose = Math.min(maxBodyY, priceToY(fp.close));
    const isBullBar = fp.close >= fp.open;
    const barAccent = isBullBar
      ? isDark ? '#10B981' : '#059669'
      : isDark ? '#EF4444' : '#DC2626';

    ctx.strokeStyle = barAccent;
    ctx.lineWidth = 1.2 * dpr;
    ctx.beginPath();
    ctx.moveTo(spineW > 0 ? barLeft + barPad + spineW / 2 : barMidX, yHigh);
    ctx.lineTo(spineW > 0 ? barLeft + barPad + spineW / 2 : barMidX, yLow);
    ctx.stroke();

    if (spineW > 0) {
      const spTop = Math.min(yOpen, yClose);
      const spH = Math.max(2 * dpr, Math.abs(yClose - yOpen));
      ctx.fillStyle = barAccent;
      ctx.fillRect(barLeft + barPad, spTop, spineW, spH);
    }

    // B. Render Price-Level Slices
    const levels = fp.sortedLevels;
    if (levels.length === 0) continue;

    // Clean opaque cell backdrop behind numeric footprint so gridlines/wicks never obscure numbers
    if (showBidAskText || showDeltaText) {
      const boxTop = Math.min(yHigh, yLow);
      const boxH = Math.max(4 * dpr, Math.abs(yLow - yHigh));
      ctx.fillStyle = cellPlateBg;
      ctx.fillRect(cellLeft, boxTop, barBodyW, boxH);
      ctx.strokeStyle = cellPlateBorder;
      ctx.lineWidth = 0.75 * dpr;
      ctx.strokeRect(cellLeft, boxTop, barBodyW, boxH);
    }

    // Find max level volume in this candle for relative bar scaling
    let maxLevelVol = 1;
    for (const lvl of levels) {
      if (lvl.totalVolume > maxLevelVol) maxLevelVol = lvl.totalVolume;
    }

    const drawnTextYs: number[] = [];
    const baseFontSize = showBidAskText
      ? Math.max(8 * dpr, Math.min(10.5 * dpr, (effectiveW * 0.14) * dpr))
      : Math.max(8 * dpr, Math.min(10 * dpr, (effectiveW * 0.24) * dpr));
    const minVerticalGap = baseFontSize + 3.5 * dpr;
    const canDrawTextAt = (yCenter: number): boolean => {
      if (yCenter > maxBodyY - baseFontSize / 2) return false;
      for (const prevY of drawnTextYs) {
        if (Math.abs(prevY - yCenter) < minVerticalGap) return false;
      }
      drawnTextYs.push(yCenter);
      return true;
    };

    // Prioritize POC first, then imbalances, then evenly spaced rows (prevents vertical text collision!)
    const orderedLevelIndices = levels
      .map((l, idx) => ({ idx, prio: l.isPoc ? 0 : (l.hasBuyImbalance || l.hasSellImbalance) ? 1 : 2 }))
      .sort((a, b) => a.prio - b.prio || a.idx - b.idx);
    const allowedTextSet = new Set<number>();
    if (showBidAskText || showDeltaText) {
      for (const item of orderedLevelIndices) {
        const lvl = levels[item.idx];
        const yCenter = (priceToY(lvl.price + tickSize / 2) + priceToY(lvl.price - tickSize / 2)) / 2;
        if (canDrawTextAt(yCenter)) {
          allowedTextSet.add(item.idx);
        }
      }
    }

    for (let lvlIdx = 0; lvlIdx < levels.length; lvlIdx++) {
      const lvl = levels[lvlIdx];
      const topY = priceToY(lvl.price + tickSize / 2);
      const bottomY = priceToY(lvl.price - tickSize / 2);
      const cellY = Math.min(topY, bottomY);
      const cellH = Math.max(1.5 * dpr, Math.abs(bottomY - topY) - 0.5 * dpr);
      if (cellY > maxBodyY) continue;

      // Value Area tinting
      if (config.showValueArea && lvl.isValueArea) {
        ctx.fillStyle = valueAreaTint;
        ctx.fillRect(cellLeft, cellY, barBodyW, cellH);
      }

      // Point of Control (POC) highlight
      if (config.showPoc && lvl.isPoc) {
        ctx.fillStyle = pocBg;
        ctx.fillRect(cellLeft, cellY, barBodyW, cellH);
        ctx.strokeStyle = pocBorder;
        ctx.lineWidth = 1.4 * dpr;
        ctx.strokeRect(cellLeft, cellY, barBodyW, cellH);
      }

      const shouldDrawText = allowedTextSet.has(lvlIdx);

      // --- Mode A1: Detailed Bid × Ask Numeric Text (Zero-Collision High Contrast) ---
      if (showBidAskText) {
        const halfW = barBodyW / 2;

        if (config.showImbalances && lvl.hasSellImbalance) {
          ctx.fillStyle = sellImbalanceBg;
          ctx.fillRect(cellLeft, cellY, halfW, cellH);
        }
        if (config.showImbalances && lvl.hasBuyImbalance) {
          ctx.fillStyle = buyImbalanceBg;
          ctx.fillRect(barMidX, cellY, halfW, cellH);
        }

        if (shouldDrawText) {
          const isCompact = effectiveW < 64;
          ctx.font = `700 ${baseFontSize}px "JetBrains Mono", monospace`;
          ctx.textBaseline = 'middle';

          // Bid Text (Left of center divider)
          ctx.fillStyle = lvl.hasSellImbalance ? sellImbalanceText : neutralBidText;
          ctx.textAlign = 'right';
          ctx.fillText(formatVol(lvl.bidVolume, isCompact), barMidX - 2.5 * dpr, cellY + cellH / 2);

          // Ask Text (Right of center divider)
          ctx.fillStyle = lvl.hasBuyImbalance ? buyImbalanceText : neutralAskText;
          ctx.textAlign = 'left';
          ctx.fillText(formatVol(lvl.askVolume, isCompact), barMidX + 2.5 * dpr, cellY + cellH / 2);
        }

        // Center separator divider
        ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.12)';
        ctx.lineWidth = 0.75 * dpr;
        ctx.beginPath();
        ctx.moveTo(barMidX, cellY);
        ctx.lineTo(barMidX, cellY + cellH);
        ctx.stroke();
      }
      // --- Mode A2: Delta Profile Numeric Mode ---
      else if (showDeltaText) {
        const deltaFraction = lvl.totalVolume > 0 ? lvl.delta / lvl.totalVolume : 0;
        const absDelta = Math.abs(deltaFraction);
        const alpha = Math.min(0.45, Math.max(0.14, absDelta * 0.55));
        ctx.fillStyle = lvl.delta >= 0
          ? `rgba(16, 185, 129, ${alpha})`
          : `rgba(239, 68, 68, ${alpha})`;
        ctx.fillRect(cellLeft, cellY, barBodyW, cellH);

        if (shouldDrawText) {
          ctx.font = `700 ${baseFontSize}px "JetBrains Mono", monospace`;
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';
          ctx.fillStyle = lvl.delta >= 0 ? buyImbalanceText : sellImbalanceText;
          ctx.fillText(formatDelta(lvl.delta, true), barMidX, cellY + cellH / 2);
        }
      }
      // --- Mode B: Dual Split Volume Profile Bars (Medium Zoom or PROFILE mode) ---
      else if (showSplitBars) {
        const halfMaxW = (barBodyW / 2) * 0.92;
        const bidBarW = Math.max(1 * dpr, (lvl.bidVolume / maxLevelVol) * halfMaxW);
        const askBarW = Math.max(1 * dpr, (lvl.askVolume / maxLevelVol) * halfMaxW);

        ctx.fillStyle = lvl.hasSellImbalance ? sellImbalanceText : isDark ? 'rgba(239, 68, 68, 0.65)' : 'rgba(220, 38, 38, 0.60)';
        ctx.fillRect(barMidX - bidBarW, cellY, bidBarW, cellH);

        ctx.fillStyle = lvl.hasBuyImbalance ? buyImbalanceText : isDark ? 'rgba(16, 185, 129, 0.65)' : 'rgba(5, 150, 105, 0.60)';
        ctx.fillRect(barMidX, cellY, askBarW, cellH);
      }
      // --- Mode C: Compact Delta Heatmap (Zoomed Out) ---
      else {
        const deltaFraction = lvl.totalVolume > 0 ? lvl.delta / lvl.totalVolume : 0;
        const absDelta = Math.abs(deltaFraction);
        const alpha = Math.min(0.85, Math.max(0.20, absDelta * 0.9));

        ctx.fillStyle = lvl.delta >= 0
          ? `rgba(16, 185, 129, ${alpha})`
          : `rgba(239, 68, 68, ${alpha})`;
        ctx.fillRect(cellLeft, cellY, barBodyW, cellH);
      }
    }

    // B2. Render Passive Absorption Marker (Target Halo / Concentric Rings)
    if (config.showAbsorption && fp.absorption) {
      const absY = priceToY(fp.absorption.price);
      const isBull = fp.absorption.isBullish;
      const absCol = isBull ? '#06B6D4' : '#A855F7'; // Cyan (Bull) / Violet (Bear)

      // Outer Halo Ring
      ctx.strokeStyle = absCol;
      ctx.lineWidth = 1.8 * dpr;
      ctx.beginPath();
      ctx.arc(barMidX, absY, 5.5 * dpr, 0, Math.PI * 2);
      ctx.stroke();

      // Inner Target Dot
      ctx.fillStyle = absCol;
      ctx.beginPath();
      ctx.arc(barMidX, absY, 2.2 * dpr, 0, Math.PI * 2);
      ctx.fill();

      // Small 'ABS' tag if wide enough
      if (effectiveW >= 36) {
        ctx.font = `bold ${7 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = absCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = isBull ? 'top' : 'bottom';
        ctx.fillText('ABS', barMidX, isBull ? absY + 7 * dpr : absY - 7 * dpr);
      }
    }

    // B3. Render Exhaustion Marker (Drying up of aggressive orders at extremes)
    if (config.showExhaustion && fp.exhaustion) {
      const exhY = priceToY(fp.exhaustion.price);
      const isBull = fp.exhaustion.isBullish;
      const exhCol = isBull ? '#38BDF8' : '#FB923C'; // Sky Blue (Low) / Orange (High)

      // Hollow Diamond Marker
      const dSize = 4 * dpr;
      ctx.strokeStyle = exhCol;
      ctx.lineWidth = 1.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(barMidX, exhY - dSize);
      ctx.lineTo(barMidX + dSize, exhY);
      ctx.lineTo(barMidX, exhY + dSize);
      ctx.lineTo(barMidX - dSize, exhY);
      ctx.closePath();
      ctx.stroke();

      // Small 'EXH' tag if wide enough
      if (effectiveW >= 36) {
        ctx.font = `bold ${7 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = exhCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = isBull ? 'top' : 'bottom';
        ctx.fillText('EXH', barMidX, isBull ? exhY + 6 * dpr : exhY - 6 * dpr);
      }
    }

    // C. Render Unfinished Business markers
    if (fp.unfinishedBusiness.high) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(barMidX, yHigh - 3 * dpr, 2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fp.unfinishedBusiness.low) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(barMidX, yLow + 3 * dpr, 2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

  }

  // ── 2.5. Docked Institutional Delta Summary Footer Table (Opaque, Non-Overlapping) ──
  if (config.showDeltaSummary) {
    const fTop = chartH - footerH;
    const rowH = footerH / 3;
    const labelColW = 36 * dpr;

    // Solid opaque footer backdrop
    ctx.fillStyle = isDark ? 'rgba(11, 15, 25, 0.96)' : 'rgba(248, 250, 252, 0.97)';
    ctx.fillRect(0, fTop, chartW, footerH);

    // Top border & row dividers
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, fTop);
    ctx.lineTo(chartW, fTop);
    ctx.stroke();

    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 0.75 * dpr;
    for (let r = 1; r <= 2; r++) {
      ctx.beginPath();
      ctx.moveTo(0, fTop + rowH * r);
      ctx.lineTo(chartW, fTop + rowH * r);
      ctx.stroke();
    }

    // Auto-stride columns so footer values NEVER collide horizontally at any zoom level
    const colStride = Math.max(1, Math.ceil(42 / Math.max(1, effectiveW)));
    const fFont = `700 ${8.5 * dpr}px "JetBrains Mono", monospace`;
    ctx.font = fFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = safeStart; i < safeEnd; i++) {
      if ((i - safeStart) % colStride !== 0) continue;
      const fp = footprints[i];
      if (!fp) continue;
      const li = i - startIdx;
      const barMidX = li * candleW + candleW / 2;
      if (barMidX < labelColW + 18 * dpr || barMidX > chartW - 14 * dpr) continue;

      const isEst = fp.classification !== 'VERIFIED_EXCHANGE_DATA';

      // Row 1: Total Volume
      ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
      ctx.fillText(formatVol(fp.totalVolume, true), barMidX, fTop + rowH * 0.5);

      // Row 2: Bar Delta
      ctx.fillStyle = fp.totalDelta >= 0
        ? (isDark ? '#34D399' : '#059669')
        : (isDark ? '#F87171' : '#DC2626');
      ctx.fillText(`${isEst ? '~' : ''}${formatDelta(fp.totalDelta, true)}`, barMidX, fTop + rowH * 1.5);

      // Row 3: Cumulative Volume Delta (CVD)
      ctx.fillStyle = fp.cumDelta >= 0
        ? (isDark ? '#6EE7B7' : '#047857')
        : (isDark ? '#FCA5A5' : '#B91C1C');
      ctx.fillText(`${fp.isNewSession ? '↺' : ''}${isEst ? '~' : ''}${formatDelta(fp.cumDelta, true)}`, barMidX, fTop + rowH * 2.5);
    }

    // Sticky Left Row Headers (VOL / Δ / CVD)
    ctx.fillStyle = isDark ? '#0F172A' : '#E2E8F0';
    ctx.fillRect(0, fTop + 1 * dpr, labelColW, footerH - 1 * dpr);
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.moveTo(labelColW, fTop);
    ctx.lineTo(labelColW, chartH);
    ctx.stroke();

    ctx.font = `800 ${8 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillStyle = isDark ? '#94A3B8' : '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VOL', labelColW / 2, fTop + rowH * 0.5);
    ctx.fillText('Δ', labelColW / 2, fTop + rowH * 1.5);
    ctx.fillText('CVD', labelColW / 2, fTop + rowH * 2.5);
  }

  // ── 3. Render Order Flow Signals (Badges & Invalidation/Target guides) ──
  if (config.showSignals && signals.length > 0) {
    for (const sig of signals) {
      if (sig.candleIndex < safeStart || sig.candleIndex >= safeEnd) continue;
      const sigCandle = candles[sig.candleIndex];
      if (!sigCandle) continue;

      const li = sig.candleIndex - startIdx;
      const x = li * candleW + candleW / 2;
      const y = priceToY(sig.price);

      const isBull = sig.isBullish;
      const badgeY = isBull ? priceToY(sigCandle.low) + 14 * dpr : priceToY(sigCandle.high) - 14 * dpr;

      // Color and Title by Signal Type
      let bgCol = isBull ? '#10B981' : '#EF4444';
      let badgeText = isBull ? '▲ OF BUY' : '▼ OF SELL';

      if (sig.type === 'BULLISH_ABSORPTION') {
        bgCol = '#06B6D4';
        badgeText = '▲ ABSORPTION';
      } else if (sig.type === 'BEARISH_ABSORPTION') {
        bgCol = '#A855F7';
        badgeText = '▼ ABSORPTION';
      } else if (sig.type === 'BULLISH_EXHAUSTION') {
        bgCol = '#38BDF8';
        badgeText = '▲ EXHAUSTION';
      } else if (sig.type === 'BEARISH_EXHAUSTION') {
        bgCol = '#FB923C';
        badgeText = '▼ EXHAUSTION';
      }

      ctx.font = `bold ${8 * dpr}px "JetBrains Mono", monospace`;
      const textW = ctx.measureText(badgeText).width;
      const padX = 4 * dpr;

      ctx.fillStyle = bgCol;
      ctx.beginPath();
      const rx = x - textW / 2 - padX;
      const ry = badgeY - 6 * dpr;
      const rw = textW + padX * 2;
      const rh = 12 * dpr;
      ctx.roundRect ? ctx.roundRect(rx, ry, rw, rh, 3 * dpr) : ctx.rect(rx, ry, rw, rh);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, x, badgeY);

      // Connecting guide line to execution level
      ctx.strokeStyle = bgCol;
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.moveTo(x, badgeY + (isBull ? -6 * dpr : 6 * dpr));
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  // ── 4. Footprint Data Source Watermark Pill (Positioned cleanly above footer, zero overlap) ──
  const verifiedBars = footprints.filter(fp => fp.classification === 'VERIFIED_EXCHANGE_DATA').length;
  const isVerified = footprints.length > 0 && verifiedBars >= Math.ceil(footprints.length * 0.5);
  const zoomHint = !showBidAskText && viewMode === 'BID_ASK' ? ' · Zoom in for Bid×Ask numbers' : '';
  const badgeText = isVerified
    ? `● ORDER FLOW: L2 VERIFIED TRADES${zoomHint}`
    : `◌ ORDER FLOW: INFERRED MICROSTRUCTURE (EST.)${zoomHint}`;

  ctx.font = `700 ${8.5 * dpr}px "JetBrains Mono", monospace`;
  const pillW = ctx.measureText(badgeText).width + 14 * dpr;
  const pillH = 16 * dpr;
  const pillX = 10 * dpr;
  const pillY = chartH - footerH - pillH - 6 * dpr;

  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.90)' : 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(pillX, pillY, pillW, pillH, 4 * dpr) : ctx.rect(pillX, pillY, pillW, pillH);
  ctx.fill();
  ctx.strokeStyle = isVerified
    ? 'rgba(16, 185, 129, 0.45)'
    : 'rgba(217, 119, 6, 0.45)';
  ctx.lineWidth = 1 * dpr;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isVerified
    ? isDark ? '#34D399' : '#047857'
    : isDark ? '#FBBF24' : '#B45309';
  ctx.fillText(badgeText, pillX + 7 * dpr, pillY + pillH / 2);

  ctx.restore();
}
