// ─── Centralized Financial Metrics Library ──────────────────────────────────
// Exhaustive catalog of institutional fundamental metrics for screening, analysis, and custom queries.

import { MetricDefinition, CompanyFundamental, QueryNode, ComparisonOperator } from './types';
import { calculatePiotroskiScore, calculateAltmanZScore, calculateBeneishMScore } from './scorecards';
import { isFinancialEntity } from './zerodhaStocks';

export const METRIC_DEFINITIONS: MetricDefinition[] = [
  // ── Valuation Metrics ──────────────────────────────────────────────────────
  {
    key: 'marketCap',
    label: 'Market Cap',
    aliases: ['Market Capitalization', 'MCAP', 'Market Capitalisation', 'MarketCap'],
    category: 'valuation',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Total market value of all outstanding shares.',
    formulaDescription: 'Current Share Price × Total Outstanding Shares',
    benchmarkGood: '> 10,000 Cr',
    decimals: 0,
    higherIsBetter: true,
  },
  {
    key: 'currentPrice',
    label: 'Price',
    aliases: ['Current Price', 'CMP', 'LTP', 'Stock Price'],
    category: 'market',
    dataType: 'currency',
    unit: '₹',
    description: 'Latest closing or traded equity price.',
    decimals: 2,
  },
  {
    key: 'pe',
    label: 'P/E',
    aliases: ['Price to Earning', 'PE', 'PE Ratio', 'P/E Ratio', 'Trailing PE'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Ratio of stock price to trailing twelve months earnings per share.',
    formulaDescription: 'Current Share Price / Trailing 12M EPS',
    benchmarkGood: '< 25x',
    decimals: 1,
    higherIsBetter: false,
  },
  {
    key: 'forwardPe',
    label: 'Fwd P/E',
    aliases: ['Forward P/E', 'Forward PE', 'Fwd PE'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Current price divided by forecasted next twelve months earnings per share.',
    formulaDescription: 'Current Price / Consensus Forward 12M EPS',
    benchmarkGood: '< 20x',
    decimals: 1,
    higherIsBetter: false,
  },
  {
    key: 'pb',
    label: 'P/B',
    aliases: ['Price to Book Value', 'PB', 'PB Ratio', 'Price/Book', 'Price to Book'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Ratio of market price to the book value per share from the balance sheet.',
    formulaDescription: 'Current Share Price / Book Value Per Share',
    benchmarkGood: '< 3.5x',
    decimals: 2,
    higherIsBetter: false,
  },
  {
    key: 'priceToSales',
    label: 'P/S',
    aliases: ['Price to Sales', 'PS', 'Price/Sales', 'PSR', 'Price to Revenue'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Ratio of market capitalization to trailing annual revenue.',
    formulaDescription: 'Market Capitalization / Total Annual Revenue',
    decimals: 2,
    higherIsBetter: false,
  },
  {
    key: 'enterpriseValue',
    label: 'EV',
    aliases: ['Enterprise Value', 'EnterpriseVal'],
    category: 'valuation',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Total theoretical acquisition cost including debt minus cash.',
    formulaDescription: 'Market Cap + Total Debt - Cash & Equivalents',
    decimals: 0,
  },
  {
    key: 'evToEbitda',
    label: 'EV/EBITDA',
    aliases: ['EV / EBITDA', 'EV to EBITDA', 'EVEBITDA'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Enterprise Value relative to operating cash profitability before D&A.',
    formulaDescription: 'Enterprise Value / Operating EBITDA',
    benchmarkGood: '< 15x',
    decimals: 1,
    higherIsBetter: false,
  },
  {
    key: 'evToEbit',
    label: 'EV/EBIT',
    aliases: ['EV / EBIT', 'EV to EBIT', 'EVEBIT'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'Enterprise Value relative to operating earnings before interest and taxes.',
    formulaDescription: 'Enterprise Value / Operating EBIT',
    decimals: 1,
    higherIsBetter: false,
  },
  {
    key: 'dividendYield',
    label: 'Div Yield',
    aliases: ['Dividend Yield', 'DY', 'Yield'],
    category: 'valuation',
    dataType: 'percent',
    unit: '%',
    description: 'Annual dividend payout expressed as a percentage of current stock price.',
    formulaDescription: '(Dividend Per Share / Current Stock Price) × 100',
    benchmarkGood: '> 1.5%',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'earningsYield',
    label: 'Earnings Yield',
    aliases: ['E/P', 'Earnings Yield %'],
    category: 'valuation',
    dataType: 'percent',
    unit: '%',
    description: 'Inverse of P/E ratio, showing company earnings generated per share price.',
    formulaDescription: '(EPS / Current Stock Price) × 100',
    benchmarkGood: '> 4.0%',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'fcfYield',
    label: 'FCF Yield',
    aliases: ['Free Cash Flow Yield', 'FCF/EV', 'Cash Flow Yield'],
    category: 'valuation',
    dataType: 'percent',
    unit: '%',
    description: 'Free cash flow generated divided by market capitalization.',
    formulaDescription: '(Free Cash Flow / Market Cap) × 100',
    benchmarkGood: '> 3.5%',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'pegRatio',
    label: 'PEG',
    aliases: ['PEG Ratio', 'PE to Growth', 'Price Earnings to Growth'],
    category: 'valuation',
    dataType: 'ratio',
    unit: 'x',
    description: 'P/E ratio divided by projected or 3-year EPS growth rate.',
    formulaDescription: 'PE Ratio / EPS Growth Rate',
    benchmarkGood: '< 1.2x',
    decimals: 2,
    higherIsBetter: false,
  },

  // ── Growth Metrics ─────────────────────────────────────────────────────────
  {
    key: 'salesGrowth1Y',
    label: 'Sales 1Y',
    aliases: ['Sales Growth 1Y', 'Sales Growth 1 Year', 'Revenue Growth 1Y', 'YoY Sales Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Annual top-line revenue growth rate over trailing 12 months.',
    benchmarkGood: '> 12%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'salesGrowth3Y',
    label: 'Sales 3Y',
    aliases: ['Sales Growth 3Y', 'Sales Growth 3 Years', 'Revenue Growth 3Y', 'Sales CAGR 3Y'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Compound Annual Growth Rate (CAGR) of revenues over past 3 years.',
    benchmarkGood: '> 15%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'salesGrowth5Y',
    label: 'Sales 5Y',
    aliases: ['Sales Growth 5Y', 'Sales Growth 5 Years', 'Revenue Growth 5Y', 'Sales CAGR 5Y', '5Y Sales Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Compound Annual Growth Rate (CAGR) of revenues over past 5 years.',
    benchmarkGood: '> 15%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'salesGrowth10Y',
    label: 'Sales 10Y',
    aliases: ['Sales Growth 10Y', 'Sales Growth 10 Years', 'Revenue Growth 10Y', '10Y Sales Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Long-term 10-year sales CAGR showing compounding power.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'profitGrowth1Y',
    label: 'Profit 1Y',
    aliases: ['Profit Growth 1Y', 'Net Profit Growth 1Y', 'PAT Growth 1Y'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Trailing 1-year net profit (PAT) expansion.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'profitGrowth3Y',
    label: 'Profit 3Y',
    aliases: ['Profit Growth 3Y', 'Profit Growth 3 Years', 'PAT CAGR 3Y', 'Net Profit Growth 3Y'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Compound Annual Growth Rate of net profit over past 3 years.',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'profitGrowth5Y',
    label: 'Profit 5Y',
    aliases: ['Profit Growth 5Y', 'Profit Growth 5 Years', 'PAT CAGR 5Y', '5Y Profit Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Compound Annual Growth Rate of net profit over past 5 years.',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'profitGrowth10Y',
    label: 'Profit 10Y',
    aliases: ['Profit Growth 10Y', 'Profit Growth 10 Years', 'PAT CAGR 10Y'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: '10-year net income CAGR for long-cycle compounding assessment.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'epsGrowth',
    label: 'EPS Growth',
    aliases: ['EPS Growth 3Y', 'Earnings Per Share Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Growth in per-share net income accounting for equity dilution.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'ebitdaGrowth',
    label: 'EBITDA Growth',
    aliases: ['Operating Profit Growth', 'EBITDA CAGR'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Core operating cash earnings growth before finance charges and D&A.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'qtrSalesGrowthYoY',
    label: 'Qtr Sales YoY',
    aliases: ['Quarterly Sales Growth YoY', 'Qtr Sales Var', 'Quarterly Revenue Growth', 'QoQ YoY Sales'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Latest quarterly revenue growth versus the same quarter last financial year.',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'qtrProfitGrowthYoY',
    label: 'Qtr Profit YoY',
    aliases: ['Quarterly Profit Growth YoY', 'Qtr Profit Var', 'Quarterly PAT Growth', 'Latest Qtr Profit Growth'],
    category: 'growth',
    dataType: 'percent',
    unit: '%',
    description: 'Latest quarterly net profit expansion relative to the previous year period.',
    decimals: 1,
    higherIsBetter: true,
  },

  // ── Profitability & Quality ────────────────────────────────────────────────
  {
    key: 'roce',
    label: 'ROCE',
    aliases: ['Return on Capital Employed', 'ROCE %', 'ROCE Ratio'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Pre-tax operating profit earned per unit of capital employed.',
    formulaDescription: 'EBIT / (Total Assets - Current Liabilities) × 100',
    benchmarkGood: '> 20%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roe',
    label: 'ROE',
    aliases: ['Return on Equity', 'ROE %', 'Return on Net Worth', 'RONW'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Net profit generated as a percentage of shareholder equity funds.',
    formulaDescription: '(Net Income / Shareholder Equity) × 100',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roic',
    label: 'ROIC',
    aliases: ['Return on Invested Capital', 'ROIC %'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Efficiency at allocating capital to profitable investments.',
    formulaDescription: 'NOPAT / Invested Capital × 100',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roa',
    label: 'ROA',
    aliases: ['Return on Assets', 'ROA %'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Net earnings generated per unit of total assets on the balance sheet.',
    formulaDescription: '(Net Income / Total Assets) × 100',
    benchmarkGood: '> 8%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'opm',
    label: 'OPM',
    aliases: ['Operating Profit Margin', 'OPM %', 'Operating Margin', 'Operating Margin %'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage of revenue left over after paying direct production and operational costs.',
    formulaDescription: '(Operating Profit / Net Sales) × 100',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'npm',
    label: 'NPM',
    aliases: ['Net Profit Margin', 'NPM %', 'Net Margin', 'PAT Margin'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage of revenue remaining as net profit after all expenses, interest, and taxes.',
    formulaDescription: '(Net Profit / Net Sales) × 100',
    benchmarkGood: '> 12%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'grossMargin',
    label: 'Gross Margin',
    aliases: ['Gross Profit Margin', 'Gross Margin %', 'GPM'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Revenue minus cost of goods sold (COGS) divided by total revenue.',
    formulaDescription: '((Revenue - Cost of Materials Consumed) / Revenue) × 100',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'ebitdaMargin',
    label: 'EBITDA Margin',
    aliases: ['EBITDA %', 'EBITDA Margin %'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: 'Core cash margin before financing costs, tax, and depreciation.',
    formulaDescription: '(Operating EBITDA / Revenue) × 100',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roce3YAvg',
    label: '3Y ROCE',
    aliases: ['ROCE 3Yr Average', '3Y ROCE Avg', 'Avg ROCE 3Y', 'Average ROCE 3Years', 'ROCE 3Y Avg'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: '3-year average Return on Capital Employed smoothing business cycle variance.',
    benchmarkGood: '> 20%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roe3YAvg',
    label: '3Y ROE',
    aliases: ['ROE 3Yr Average', '3Y ROE Avg', 'Avg ROE 3Y', 'Average ROE 3Years', 'ROE 3Y Avg'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: '3-year average Return on Equity.',
    benchmarkGood: '> 18%',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'roce5YAvg',
    label: '5Y ROCE',
    aliases: ['ROCE 5Yr Average', '5Y ROCE Avg', 'Avg ROCE 5Y', 'ROCE 5Y Avg'],
    category: 'profitability',
    dataType: 'percent',
    unit: '%',
    description: '5-year average Return on Capital Employed demonstrating durable economic moats.',
    decimals: 1,
    higherIsBetter: true,
  },

  // ── Financial Health & Solvency ───────────────────────────────────────────
  {
    key: 'debtToEquity',
    label: 'D/E',
    aliases: [
      'Debt to Equity',
      'Debt to Equity Ratio',
      'Debt / Equity',
      'Debt/Equity',
      'DE Ratio',
      'D/E Ratio',
      'D/E',
      'Debt-to-Equity',
      'Debt to Net Worth',
      'Debt / Net Worth',
      'Debt/Net Worth',
      'Total Debt to Equity',
      'Total Debt / Equity',
      'Total Debt to Net Worth',
      'Total Debt / Net Worth',
    ],
    category: 'health',
    dataType: 'ratio',
    unit: 'x',
    description: 'Total borrowings divided by shareholders equity. Values below 0.5 imply conservative balance sheet.',
    formulaDescription: 'Total Debt / Total Shareholder Equity',
    benchmarkGood: '< 0.5x',
    decimals: 2,
    higherIsBetter: false,
  },
  {
    key: 'totalDebt',
    label: 'Total Debt',
    aliases: ['Borrowings', 'Total Borrowings', 'Debt Cr', 'Total Debt Cr', 'Debt'],
    category: 'health',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Total short-term and long-term borrowings from banks and financial institutions.',
    formulaDescription: 'Short Term Borrowings + Long Term Borrowings',
    decimals: 0,
    higherIsBetter: false,
  },
  {
    key: 'netDebt',
    label: 'Net Debt',
    aliases: ['Net Debt Cr', 'Net Debt / Cash'],
    category: 'health',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Total borrowings minus cash & cash equivalents. Negative value means cash rich.',
    formulaDescription: 'Total Borrowings - Cash & Liquid Investments',
    decimals: 0,
    higherIsBetter: false,
  },
  {
    key: 'interestCoverage',
    label: 'Int Coverage',
    aliases: ['Interest Coverage Ratio', 'Interest Coverage', 'ICR'],
    category: 'health',
    dataType: 'ratio',
    unit: 'x',
    description: 'How many times operating earnings (EBIT) cover annual finance and interest costs.',
    formulaDescription: 'EBIT / Annual Interest Expense',
    benchmarkGood: '> 5.0x',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'currentRatio',
    label: 'Current Ratio',
    aliases: ['CR', 'Current Assets to Liabilities'],
    category: 'health',
    dataType: 'ratio',
    unit: 'x',
    description: 'Short-term liquidity: current assets divided by current liabilities.',
    formulaDescription: 'Current Assets / Current Liabilities',
    benchmarkGood: '> 1.33x',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'quickRatio',
    label: 'Quick Ratio',
    aliases: ['Acid Test', 'QR'],
    category: 'health',
    dataType: 'ratio',
    unit: 'x',
    description: 'Liquid assets (excluding inventories) divided by short-term obligations.',
    formulaDescription: '(Current Assets - Inventories) / Current Liabilities',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'cfo',
    label: 'CFO',
    aliases: ['Cash from Operations', 'Operating Cash Flow', 'OCF'],
    category: 'health',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Actual cash generated by core commercial activities over the last year.',
    formulaDescription: 'Operating Cash Flow from Audited Cash Flow Statement',
    decimals: 0,
    higherIsBetter: true,
  },
  {
    key: 'freeCashFlow',
    label: 'FCF',
    aliases: ['Free Cash Flow', 'Free Cash Flow Cr', 'FCF'],
    category: 'health',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Operating cash flow minus capital expenditures (cash available for expansion, dividends, debt reduction).',
    formulaDescription: 'Operating Cash Flow - Capital Expenditure',
    benchmarkGood: '> 0',
    decimals: 0,
    higherIsBetter: true,
  },
  {
    key: 'cashConversionCycle',
    label: 'Cash Cycle',
    aliases: ['Cash Conversion Cycle', 'CCC', 'Working Capital Cycle', 'CCC Days'],
    category: 'health',
    dataType: 'integer',
    unit: 'days',
    description: 'Days required to convert inventory and resources into cash flows from sales.',
    formulaDescription: 'Debtor Days + Inventory Days - Creditor Days',
    benchmarkGood: '< 60 days',
    decimals: 0,
    higherIsBetter: false,
  },
  {
    key: 'workingCapitalDays',
    label: 'WC Days',
    aliases: ['Working Capital Days', 'WC Days', 'Working Cap Days'],
    category: 'health',
    dataType: 'integer',
    unit: 'days',
    description: 'Number of days needed to fund ongoing working capital requirements.',
    formulaDescription: '((Current Assets - Current Liabilities - Surplus Cash) / Annual Sales) × 365',
    decimals: 0,
    higherIsBetter: false,
  },
  {
    key: 'capex',
    label: 'CapEx',
    aliases: ['Capital Expenditure', 'Capex', 'CapEx Cr'],
    category: 'health',
    dataType: 'currency',
    unit: 'Cr',
    description: 'Funds used to acquire, upgrade, and maintain physical fixed assets.',
    formulaDescription: 'Purchase of Property, Plant, Equipment & Intangibles from Cash Flow Statement',
    decimals: 0,
  },
  {
    key: 'debtReduction3Y',
    label: 'Debt Red 3Y',
    aliases: ['Debt Reduction 3Y', 'Debt Deleveraging', 'Debt Paydown 3Y'],
    category: 'health',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage change in total borrowings over past 3 financial years.',
    formulaDescription: '((Total Debt 3Y Ago - Current Total Debt) / Total Debt 3Y Ago) × 100',
    decimals: 1,
    higherIsBetter: true,
  },
  {
    key: 'piotroskiScore',
    label: 'Piotroski',
    aliases: ['Piotroski F-Score', 'Piotroski', 'F-Score', 'FScore', 'Piotroski Score'],
    category: 'health',
    dataType: 'integer',
    unit: '/9',
    description: 'Joseph Piotroski 9-point fundamental accounting quality score (8-9 Strong, 0-2 Weak).',
    benchmarkGood: '>= 7',
    decimals: 0,
    higherIsBetter: true,
  },
  {
    key: 'altmanZScore',
    label: 'Altman Z',
    aliases: ['Altman Z-Score', 'Altman Z', 'Z-Score', 'ZScore', 'Altman Z Score'],
    category: 'health',
    dataType: 'ratio',
    unit: '',
    description: 'Edward Altman insolvency prediction formula (> 2.99 Safe Zone, < 1.81 Distress Zone).',
    benchmarkGood: '> 2.99',
    decimals: 2,
    higherIsBetter: true,
  },

  // ── Ownership & Governance ────────────────────────────────────────────────
  {
    key: 'promoterHolding',
    label: 'Promoter %',
    aliases: ['Promoter Holding', 'Promoter %', 'Promoters', 'Insider Ownership'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Equity stake held by the company founders and promoter group.',
    benchmarkGood: '> 50%',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'promoterHoldingChange3Y',
    label: 'Prom Change 3Y',
    aliases: ['Change in Promoter Holding 3Y', 'Promoter Holding Change', 'Promoter Change 3Y'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Net percentage point increase or decrease in promoter ownership over 3 years.',
    formulaDescription: 'Current Promoter Stake % - Promoter Stake % 3 Years Ago',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'pledgedPct',
    label: 'Pledged %',
    aliases: ['Pledged Promoter Shares %', 'Pledged Shares', 'Pledge %', 'Promoter Pledge %', 'Pledged %'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage of promoter holdings mortgaged or pledged for loans.',
    benchmarkGood: '< 5%',
    decimals: 2,
    higherIsBetter: false,
  },
  {
    key: 'fiiHolding',
    label: 'FII %',
    aliases: ['FII Holding', 'FII %', 'Foreign Institutional Holding', 'FPI Holding'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage held by Foreign Institutional Investors and international funds.',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'diiHolding',
    label: 'DII %',
    aliases: ['DII Holding', 'DII %', 'Domestic Institutional Holding', 'Mutual Funds Holding'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage held by Domestic Institutional Investors (Mutual Funds, Insurance, Banks).',
    decimals: 2,
    higherIsBetter: true,
  },
  {
    key: 'publicHolding',
    label: 'Public %',
    aliases: ['Public Holding', 'Public %', 'Retail Holding'],
    category: 'ownership',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage held by individual retail investors and non-institutional public.',
    decimals: 2,
  },

  // ── Market Metrics ────────────────────────────────────────────────────────
  {
    key: 'priceTo52WHighPct',
    label: '52W High %',
    aliases: ['Price to 52W High %', 'Discount to 52W High', 'Dist to High %'],
    category: 'market',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage distance of current price relative to its 52-week peak.',
    decimals: 1,
  },
  {
    key: 'volume',
    label: 'Volume',
    aliases: ['Average Trading Volume', 'Volume', 'Avg Volume', 'Daily Volume'],
    category: 'market',
    dataType: 'integer',
    unit: 'shares',
    description: 'Average 30-day daily traded share turnover volume across NSE and BSE.',
    formulaDescription: '30-Day Average Traded Daily Volume across Exchanges',
    decimals: 0,
  },
  {
    key: 'beta',
    label: 'Beta',
    aliases: ['Beta 1Y', 'Market Beta'],
    category: 'market',
    dataType: 'ratio',
    unit: '',
    description: 'Statistical volatility measure relative to the benchmark index (1.0 = index parity).',
    formulaDescription: 'Covariance(Stock Daily Returns, Benchmark Index Daily Returns) / Variance(Benchmark Index Daily Returns)',
    decimals: 2,
  },
  {
    key: 'distanceSma200Pct',
    label: '200 SMA %',
    aliases: ['Distance to 200 SMA %', 'Dist 200 SMA', 'Distance 200 SMA %'],
    category: 'market',
    dataType: 'percent',
    unit: '%',
    description: 'Percentage premium or discount of current price relative to 200-day SMA.',
    decimals: 1,
  },
];

// ── Metric Map for Instant O(1) Lookups ─────────────────────────────────────
export const METRIC_MAP = new Map<string, MetricDefinition>();
export const ALIAS_MAP = new Map<string, string>();

METRIC_DEFINITIONS.forEach((def) => {
  METRIC_MAP.set(def.key.toLowerCase(), def);
  ALIAS_MAP.set(def.key.toLowerCase(), def.key);
  ALIAS_MAP.set(def.label.toLowerCase(), def.key);
  
  def.aliases.forEach((alias) => {
    ALIAS_MAP.set(alias.toLowerCase(), def.key);
    // Also remove spaces, dots, slashes for resilient fuzzy token matching
    const stripped = alias.toLowerCase().replace(/[\s\.\-_/]/g, '');
    ALIAS_MAP.set(stripped, def.key);
  });
  const strippedKey = def.key.toLowerCase().replace(/[\s\.\-_/]/g, '');
  ALIAS_MAP.set(strippedKey, def.key);
  const strippedLabel = def.label.toLowerCase().replace(/[\s\.\-_/]/g, '');
  ALIAS_MAP.set(strippedLabel, def.key);
});

/** Resolve any user-typed name or alias to canonical metric key */
export function resolveMetricKey(nameOrAlias: string): string | null {
  if (!nameOrAlias) return null;
  const clean = nameOrAlias.trim().toLowerCase();
  if (ALIAS_MAP.has(clean)) {
    return ALIAS_MAP.get(clean)!;
  }
  const stripped = clean.replace(/[\s\.\-_/]/g, '');
  if (ALIAS_MAP.has(stripped)) {
    return ALIAS_MAP.get(stripped)!;
  }
  return null;
}

/** Get Metric Definition */
export function getMetricDefinition(key: string): MetricDefinition | undefined {
  const canonical = resolveMetricKey(key) || key;
  return METRIC_MAP.get(canonical.toLowerCase());
}

/**
 * Metrics explicitly excluded from interactive Query Builder interfaces:
 * - 3Y ROCE (roce3YAvg)
 * - 5Y ROCE (roce5YAvg)
 * - 52W High % (priceTo52WHighPct)
 * - 200 SMA % (distanceSma200Pct)
 */
export const QUERY_BUILDER_EXCLUDED_KEYS = new Set<string>([
  'roce3YAvg',
  'roce5YAvg',
  'priceTo52WHighPct',
  'distanceSma200Pct',
]);

/**
 * Metric definitions available for interactive Query Builder interfaces
 */
export const QUERY_BUILDER_METRICS: MetricDefinition[] = METRIC_DEFINITIONS.filter(
  (m) => !QUERY_BUILDER_EXCLUDED_KEYS.has(m.key)
);

/**
 * Identifies if any query node in the AST uses an excluded Query Builder metric.
 */
export function findExcludedQueryBuilderMetrics(node: QueryNode): string[] {
  if (node.type === 'CONDITION') {
    const canonical = resolveMetricKey(node.metricKey) || node.metricKey;
    if (QUERY_BUILDER_EXCLUDED_KEYS.has(canonical)) {
      const def = getMetricDefinition(canonical);
      return [def ? def.label : node.metricKey];
    }
    return [];
  }
  if (node.type === 'LOGICAL') {
    const left = findExcludedQueryBuilderMetrics(node.left);
    const right = findExcludedQueryBuilderMetrics(node.right);
    return Array.from(new Set([...left, ...right]));
  }
  if (node.type === 'NOT') {
    return findExcludedQueryBuilderMetrics(node.node);
  }
  return [];
}

/** Get value of a metric from a company object safely */
export function getMetricValue(
  company: CompanyFundamental,
  metricKey: string
): number | null {
  const canonical = resolveMetricKey(metricKey) || metricKey;

  const isFin = isFinancialEntity(company.symbol, company.name, company.sector, company.industry);

  // Structural BFSI exclusions: Banks, NBFCs, and financial entities do not report standard
  // industrial working capital, operating cash flows, or Altman Z bankruptcy metrics under Ind AS 109 / RBI regulations.
  if (isFin) {
    if (
      canonical === 'altmanZScore' ||
      canonical === 'workingCapitalDays' ||
      canonical === 'cashConversionCycle' ||
      canonical === 'currentRatio' ||
      canonical === 'quickRatio' ||
      canonical === 'cfo' ||
      canonical === 'freeCashFlow' ||
      canonical === 'fcfYield' ||
      canonical === 'debtToEquity' ||
      canonical === 'interestCoverage' ||
      canonical === 'grossMargin' ||
      canonical === 'ebitdaMargin' ||
      canonical === 'evToEbitda' ||
      canonical === 'evToEbit' ||
      canonical === 'capex'
    ) {
      return null;
    }
  }

  // On-the-fly evaluation of institutional scorecards & technical indicators
  if (canonical === 'piotroskiScore') {
    if (isFin) return null;
    if (typeof company.piotroskiScore === 'number') return company.piotroskiScore;
    return calculatePiotroskiScore(company).score;
  }
  if (canonical === 'altmanZScore') {
    if (isFin) return null;
    if (typeof company.altmanZScore === 'number') return company.altmanZScore;
    return calculateAltmanZScore(company).score;
  }
  if (canonical === 'beneishMScore') {
    return calculateBeneishMScore(company).score;
  }
  // SC2: Return null for technical indicators unless real precomputed values exist on the record
  if (canonical === 'rsi14') {
    const v = (company as any).rsi14;
    return typeof v === 'number' && !Number.isNaN(v) ? v : null;
  }
  if (canonical === 'sma50') {
    const v = (company as any).sma50;
    return typeof v === 'number' && !Number.isNaN(v) && v > 0 ? v : null;
  }
  if (canonical === 'sma200') {
    const v = (company as any).sma200;
    return typeof v === 'number' && !Number.isNaN(v) && v > 0 ? v : null;
  }
  if (canonical === 'distanceSma200Pct') {
    const sma200 = (company as any).sma200;
    if (typeof sma200 === 'number' && sma200 > 0 && company.currentPrice > 0) {
      return Math.round((((company.currentPrice - sma200) / sma200) * 100) * 10) / 10;
    }
    return null;
  }
  if (canonical === 'macd') {
    const v = (company as any).macd;
    return typeof v === 'number' && !Number.isNaN(v) ? v : null;
  }
  if (canonical === 'debtToEquity') {
    if (isFin) return null;
    if (typeof company.debtToEquity === 'number' && !Number.isNaN(company.debtToEquity)) {
      return company.debtToEquity;
    }
    const totalDebt = (company as any).totalDebt;
    const netDebt = company.netDebt;
    if (totalDebt === 0 || (netDebt != null && netDebt <= 0 && totalDebt === 0)) {
      return 0.0;
    }
    return null;
  }
  if (canonical === 'totalDebt') {
    if (isFin) return null;
    const debt = (company as any).totalDebt;
    if (typeof debt === 'number') return debt;
    if (company.netDebt != null && company.netDebt <= 0 && debt === 0) return 0;
    return null;
  }

  const raw = (company as any)[canonical];
  if (raw === undefined || raw === null || Number.isNaN(raw)) {
    return null;
  }
  return typeof raw === 'number' ? raw : null;
}

/**
 * SC6: Returns the display/storage unit for a metric in the given market
 * (India stores currency scale in 'Cr', USA/UAE in 'B').
 */
export function getMetricUnitForMarket(metricKey: string, market: string = 'INDIA'): string {
  const def = getMetricDefinition(metricKey);
  if (!def) return '';
  if (def.unit === 'Cr' && market.toUpperCase() !== 'INDIA') {
    return 'B';
  }
  return def.unit || '';
}

/**
 * SC7: Computes coverage statistics across a company universe for all defined metrics.
 */
export function computeMetricCoverage(
  companies: CompanyFundamental[]
): Record<string, { count: number; total: number; coveragePct: number }> {
  const total = companies.length;
  const out: Record<string, { count: number; total: number; coveragePct: number }> = {};
  for (const def of METRIC_DEFINITIONS) {
    let count = 0;
    for (let i = 0; i < total; i++) {
      const val = getMetricValue(companies[i], def.key);
      if (val !== null && val !== undefined && !Number.isNaN(val)) {
        count++;
      }
    }
    out[def.key] = {
      count,
      total,
      coveragePct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    };
  }
  return out;
}

/** Institutional Number Formatter */
export function formatMetricValue(
  val: number | null | undefined,
  metricKey: string,
  currencySymbol: string = '₹'
): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '—';
  }

  const def = getMetricDefinition(metricKey);
  const decimals = def?.decimals ?? 1;
  const isIndia = currencySymbol === '₹';
  const locale = isIndia ? 'en-IN' : 'en-US';

  if (def?.dataType === 'percent') {
    return `${val.toFixed(decimals)}%`;
  }

  if (def?.dataType === 'ratio') {
    return `${val.toFixed(decimals)}x`;
  }

  if (def?.dataType === 'currency') {
    if (def.unit === 'Cr') {
      if (isIndia) {
        return `${currencySymbol}${val.toLocaleString('en-IN', { maximumFractionDigits: decimals })} Cr`;
      }
      // USA ($) and UAE (AED) store scale values in Billions
      const absVal = Math.abs(val);
      if (absVal >= 1000) {
        return `${currencySymbol}${(val / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}T`;
      }
      const fracDigits = absVal > 0 && absVal < 100 ? 2 : 1;
      return `${currencySymbol}${val.toLocaleString('en-US', { minimumFractionDigits: fracDigits, maximumFractionDigits: fracDigits })}B`;
    }
    return `${currencySymbol}${val.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }

  if (def?.dataType === 'integer') {
    return val.toLocaleString(locale, { maximumFractionDigits: 0 });
  }

  return val.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Institutional Default Condition Provider for Custom Queries & Visual Filters.
 * Tailors operator and value to each specific metric's real-world financial domain.
 */
export function getDefaultConditionForMetric(
  metricKeyOrDef: string | MetricDefinition,
  market?: 'INDIA' | 'USA' | 'UAE' | 'ALL'
): {
  operator: ComparisonOperator;
  value: number;
  formattedValue: string;
} {
  const def = typeof metricKeyOrDef === 'string' ? getMetricDefinition(metricKeyOrDef) : metricKeyOrDef;
  if (!def) {
    return { operator: '>', value: 15, formattedValue: '15' };
  }

  // 1. Specific institutional benchmarks tailored to each financial domain & market unit
  //    (INDIA: ₹ Cr; USA: $ Billions; UAE: AED Billions)
  switch (def.key) {
    // Valuation
    case 'marketCap':
      if (market === 'USA') return { operator: '>', value: 100, formattedValue: '100' };
      if (market === 'UAE') return { operator: '>', value: 20, formattedValue: '20' };
      return { operator: '>', value: 5000, formattedValue: '5000' };
    case 'currentPrice':
      if (market === 'USA') return { operator: '>', value: 50, formattedValue: '50' };
      if (market === 'UAE') return { operator: '>', value: 2, formattedValue: '2' };
      return { operator: '>', value: 100, formattedValue: '100' };
    case 'pe':
      return { operator: '<', value: 25, formattedValue: '25' };
    case 'forwardPe':
      return { operator: '<', value: 20, formattedValue: '20' };
    case 'pb':
      return { operator: '<', value: 3.0, formattedValue: '3.0' };
    case 'priceToSales':
      return { operator: '<', value: 3.0, formattedValue: '3.0' };
    case 'evToEbitda':
      return { operator: '<', value: 15, formattedValue: '15' };
    case 'evToEbit':
      return { operator: '<', value: 20, formattedValue: '20' };
    case 'enterpriseValue':
      if (market === 'USA') return { operator: '>', value: 50, formattedValue: '50' };
      if (market === 'UAE') return { operator: '>', value: 10, formattedValue: '10' };
      return { operator: '>', value: 1000, formattedValue: '1000' };
    case 'earningsYield':
      return { operator: '>', value: 5.0, formattedValue: '5.0' };
    case 'dividendYield':
      return { operator: '>', value: 1.5, formattedValue: '1.5' };
    case 'fcfYield':
      return { operator: '>', value: 3.0, formattedValue: '3.0' };
    case 'pegRatio':
      return { operator: '<', value: 1.5, formattedValue: '1.5' };

    // Solvency & Financial Health
    case 'debtToEquity':
      return { operator: '<', value: 0.5, formattedValue: '0.5' };
    case 'totalDebt':
      if (market === 'USA') return { operator: '<', value: 20, formattedValue: '20' };
      if (market === 'UAE') return { operator: '<', value: 10, formattedValue: '10' };
      return { operator: '<', value: 500, formattedValue: '500' };
    case 'netDebt':
      return { operator: '<', value: 0, formattedValue: '0' };
    case 'interestCoverage':
      return { operator: '>', value: 5.0, formattedValue: '5.0' };
    case 'currentRatio':
      return { operator: '>', value: 1.33, formattedValue: '1.33' };
    case 'quickRatio':
      return { operator: '>', value: 1.0, formattedValue: '1.0' };
    case 'cfo':
      if (market === 'USA') return { operator: '>', value: 5, formattedValue: '5' };
      if (market === 'UAE') return { operator: '>', value: 1, formattedValue: '1' };
      return { operator: '>', value: 100, formattedValue: '100' };
    case 'freeCashFlow':
      return { operator: '>', value: 50, formattedValue: '50' };
    case 'capex':
      return { operator: '>', value: 20, formattedValue: '20' };
    case 'workingCapitalDays':
      return { operator: '<', value: 60, formattedValue: '60' };
    case 'cashConversionCycle':
      return { operator: '<', value: 60, formattedValue: '60' };
    case 'debtReduction3Y':
      return { operator: '>', value: 10, formattedValue: '10' };
    case 'piotroskiScore':
      return { operator: '>=', value: 7, formattedValue: '7' };
    case 'altmanZScore':
      return { operator: '>', value: 3.0, formattedValue: '3.0' };
    case 'beneishMScore':
      return { operator: '<', value: -2.22, formattedValue: '-2.22' };

    // Profitability & Quality
    case 'roce':
      return { operator: '>', value: 20, formattedValue: '20' };
    case 'roe':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'roic':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'roa':
      return { operator: '>', value: 8, formattedValue: '8' };
    case 'opm':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'npm':
      return { operator: '>', value: 10, formattedValue: '10' };
    case 'grossMargin':
      return { operator: '>', value: 30, formattedValue: '30' };
    case 'ebitdaMargin':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'roce3YAvg':
      return { operator: '>', value: 20, formattedValue: '20' };
    case 'roe3YAvg':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'roce5YAvg':
      return { operator: '>', value: 18, formattedValue: '18' };

    // Growth
    case 'salesGrowth1Y':
      return { operator: '>', value: 12, formattedValue: '12' };
    case 'salesGrowth3Y':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'salesGrowth5Y':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'salesGrowth10Y':
      return { operator: '>', value: 12, formattedValue: '12' };
    case 'profitGrowth1Y':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'profitGrowth3Y':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'profitGrowth5Y':
      return { operator: '>', value: 18, formattedValue: '18' };
    case 'profitGrowth10Y':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'epsGrowth':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'ebitdaGrowth':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'qtrSalesGrowthYoY':
      return { operator: '>', value: 10, formattedValue: '10' };
    case 'qtrProfitGrowthYoY':
      return { operator: '>', value: 15, formattedValue: '15' };

    // Ownership & Shareholding
    case 'promoterHolding':
      return { operator: '>', value: 50, formattedValue: '50' };
    case 'pledgedPct':
      return { operator: '<', value: 5, formattedValue: '5' };
    case 'fiiHolding':
      return { operator: '>', value: 5, formattedValue: '5' };
    case 'diiHolding':
      return { operator: '>', value: 5, formattedValue: '5' };
    case 'promoterHoldingChange3Y':
      return { operator: '>', value: 0, formattedValue: '0' };
    case 'publicHolding':
      return { operator: '<', value: 40, formattedValue: '40' };

    // Market & Technicals
    case 'beta':
      return { operator: '<', value: 1.2, formattedValue: '1.2' };
    case 'rsi14':
      return { operator: '<', value: 70, formattedValue: '70' };
    case 'distanceSma200Pct':
      return { operator: '>', value: 0, formattedValue: '0' };
    case 'priceTo52WHighPct':
      return { operator: '>', value: -20, formattedValue: '-20' };
    case 'priceReturn1M':
      return { operator: '>', value: 0, formattedValue: '0' };
    case 'priceReturn1Y':
      return { operator: '>', value: 15, formattedValue: '15' };
    case 'volume':
      return { operator: '>', value: 100000, formattedValue: '100000' };
    case 'high52W':
      return { operator: '>', value: 100, formattedValue: '100' };
    case 'low52W':
      return { operator: '>', value: 50, formattedValue: '50' };
    case 'sma50':
      return { operator: '>', value: 100, formattedValue: '100' };
    case 'sma200':
      return { operator: '>', value: 100, formattedValue: '100' };
    case 'macd':
      return { operator: '>', value: 0, formattedValue: '0' };
  }

  // 2. Parse benchmarkGood if available (e.g. "> 18%", "< 3.5x", ">= 7")
  if (def.benchmarkGood) {
    const m = def.benchmarkGood.match(/([><=]+)\s*([\d\.,]+)/);
    if (m) {
      const op = m[1] as ComparisonOperator;
      const cleanNum = m[2].replace(/,/g, '');
      const parsedNum = parseFloat(cleanNum);
      if (!Number.isNaN(parsedNum)) {
        return { operator: op, value: parsedNum, formattedValue: cleanNum };
      }
    }
  }

  // 3. Fallback based on data type and higherIsBetter
  const op: ComparisonOperator = def.higherIsBetter === false ? '<' : '>';
  if (def.dataType === 'percent') {
    return { operator: op, value: 15, formattedValue: '15' };
  }
  if (def.dataType === 'ratio') {
    return { operator: op, value: 1.5, formattedValue: '1.5' };
  }
  if (def.dataType === 'currency') {
    return { operator: op, value: 500, formattedValue: '500' };
  }
  return { operator: op, value: 10, formattedValue: '10' };
}
