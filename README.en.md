# X4 Markets - Exchange

[简体中文](README.md) · **English** · [Steam Workshop 2.02](https://steamcommunity.com/sharedfiles/filedetails/?id=3859571700&l=english) · [2.00 release notes](docs/release-2.00.md)

**Back up your save before updating.** Restart X4 with only one copy of the exchange enabled. Check positions, orders and loans. Existing contracts keep their margin terms until you add to a position. If a save fails to load or balances look wrong, keep the original and try a new game.

<!-- workshop:start -->
A shipyard has twenty hulls on order and no Hull Parts. Do you back the supplier, short the shipyard or deliver the missing cargo yourself?

**X4 Markets** brings stocks, indices, forex and commodity futures into the universe you are playing. Factory stocks, production, ship deliveries, shipping losses and changes of sector control all feed into prices. A war can fill a weapons factory's order book while cutting a haulier's route in half. Trade from your cockpit or fly out and check the story yourself.

## Your first trade

1. Expand the top bar and click the bar chart beside Map. You can also choose **X4 Markets** in Ship or Docked Interaction, or right-click a known ship or station on the map.
2. New accounts start with **0 Cr**. Open **Banking → Transfers**, choose Deposit, enter an amount and press Enter or select 5%, 20%, 50% or All. Review and confirm. All wallet transfers take place in the game.
3. Search **ARG** or **XEN** in Trade and pick a stock on an open exchange. Check **Company** to see what it makes, then try a small spot purchase. Open **Guide** in the top right for help.

## Follow the money

- **Trace the supply chain.** Switch from candles, moving averages and open profit to station records. Check inventory, inputs and customers. Use HQ map to locate a headquarters you have discovered.
- **Hear both sides.** In He Said, She Fired both sides can claim victory. Wait for Fact Frigates to check the claims. Hull Street Journal tracks yards and supplies. The Rumour Mill carries tips.
- **See who benefits.** An Energy Cell shortage can give a power plant with stock to sell more bargaining power while raising costs for its customers. Open Related to see why the same story reads as bullish, bearish or neutral for each instrument. Red and green follow your price colours. Grey means neutral or unclear.
- **See who's buying.** Open Factions for local industries and market preferences. Every ten game minutes, Rankings reveals the positions and results of simulated retail traders, specialists and institutions. You can join the table too.
- **Set your terms.** Buy spot, go long or short, place limit or trigger orders and cap automatic margin top-ups. Trader Rank unlocks leverage from a 5× ceiling to 1,000× for free. At high leverage a small move against you can liquidate your position.
- **Raise capital.** Take out a loan, repay it, subscribe to an IPO or list your own business. Late payments cost you fees and credit. Repayments draw only on available trading cash.

## Before you play

**Requires X4 9.00 or later. No DLC or other mods required.** Subscribe, restart X4 and check that X4 Markets - Exchange is enabled under Extensions. If you installed a copy manually, enable only one copy.

Available in English and Simplified Chinese. The market runs on game time and pauses with it. Available factions and listings depend on your universe, story progress and active expansions.

Company brands, currencies, policies and trader orders are simulations. Market inputs come from your game. Simulated funds cannot spend a faction's in-game balance. Keep a separate save before trying the mod.

[Source and developer guides on GitHub](https://github.com/VenBls/x4-markets) (optional, the repository may differ from the Workshop build)
<!-- workshop:end -->

## In the game

In Docked Interaction, choose the wide blue button below the icons. The small bar chart next to Map opens the same screen in flight.

![Opening the exchange while docked](docs/gallery/entry.jpg)

This screenshot shows 1.17. In **2.00**, select a symbol on the left and use Up/Down to browse. Read pricing, news and profiles below the chart. Manage positions, orders and fills below the order ticket on the right. Rankings and Factions now sit where the web button appears in this image.

- **Factions → Compare factions** puts two radar charts on a common scale. Compare fleets, territory, workers, production, shipyards, logistics, inventory, market cap, facilities and estimated wealth. Check the figures below the charts. Only large gaps use gain and loss colours.
- **Rankings → Rich list** shows your next rival and the distance to a faction’s estimated wealth. Inspect a founder’s company ties, position and investment approach. Sovereign, support, central bank, defence and supply desks have separate mandates. Disclosures refresh every ten game minutes.

As of 1.20, X4’s top menu stays visible on every exchange page. Click Map to check a battle, then use the bar chart beside it to return. Switching menus discards unconfirmed previews. Open positions and orders remain subject to the usual trading rules.

![Three-column trading desk in X4 1.17](docs/gallery/trading-117.jpg)

## 2.02 charts and manual installation

Line and candle charts share five windows of **90, 180, 300, 600 and 1800 game minutes**. Expand keeps the symbol list visible. Restore brings back the order ticket. Longer windows group recorded quotes, with elapsed exchange minutes on the horizontal axis. Existing saves retain their history and collect more as you play.

2.01 removes the 10 million Cr limit per transfer. Select All to deposit your full game wallet balance or withdraw all eligible trading cash in one transfer.

2.00 changes how factory quotes affect stocks and futures. Base commission is now 0.05% per side. Futures reversals, small-faction currencies and low index volatility still need testing. See the [status and in-game checklist](docs/finance-rc5-status.md) in Chinese.

**Company reports.** Production still counts without a sell offer. Expand Company details to see the trial valuation, a pro forma issue and a four-report dividend estimate. Check the trading hours section in Help for sampling gaps. Trial dividends never credit your balance.

**Contract funding has changed.** Trader ranks still unlock up to 1,000×. Opening or increasing a position requires margin and a reserve totaling at least 12.5% of notional, plus fees. Opposite trades close existing contracts first. The remainder requires a fresh funds check. The reserve does not postpone liquidation. Gap losses can draw on trading cash.

Company details show a trial quote when data permits, registered fund shares and available shares. Orders still use the original market quote. Company issue proceeds stay in corporate escrow. See [offline results and in-game checks](docs/finance-rc200.md) in Chinese.

Select an Argon Hull Parts or Energy Cells company, open **Company → Expand** and page through to **Known pilot sites**. Compare production, inventory, missing quotes and deliveries at stations you have discovered. The Energy Cells sample covers one plant. These readings have no effect on prices or settlement. Payments remain unverified. See the [offline results and limitations](docs/finance-validation.md#m1) in Chinese.

Open **Station ledger → Assets and recipes** at a known pilot site to see facility and inventory estimates, input costs, possible batches and the first likely shortage. Recyclers share time between two products. Unmatched lines show activity only. See the [M2 checks and limits](docs/finance-validation.md#m2) in Chinese.

Open **Station ledger → Station report / Company report** for the current period and latest hourly disclosure. Order values, catalog estimates, material contribution and estimated working capital are shown separately. Internal transfers do not count as external sales. Cash, liabilities and net income remain unverified. See [M3 accounting checks](docs/finance-validation.md#m3) in Chinese.

For an Argon Hull Parts or Energy Cells company, open **Company → Expand → Local yards**. Compare current ship orders, shared stock and inbound reservations. Competing yards draw from one supply pool. The estimate shows potential cover and the remaining gap. It books no sales. See the [M4 checks](docs/finance-validation.md#m4) in Chinese.

Open **Station ledger → Forecast** for a one-game-hour outlook on output, sustainable deliveries and material margin. Allow at least 80 game minutes of continuous observations. The pilot checks base batches against stock flows and lists potential yard purchases separately. See the [M5 checks](docs/finance-validation.md#m5) in Chinese.

**Use a separate test save.** With X4 closed, run `./tools/package-exchange.ps1` in PowerShell 7.2 or later. Unzip `dist/x4m_exchange-research.zip` to a temporary folder. Back up any previous manual installation outside the game. Copy the extracted `x4m_exchange` folder to `extensions/x4m_exchange_rc` to keep Workshop files separate. Enable only the manual copy, restart X4 and check for **2.00** on the trading desk. To roll back, restore the previous version and the save you made before testing. The diagnostic probe is separate from the exchange.

The [player guide](extension/README.md) and [model notes](docs/market-118.md) cover trading hours, settlement, credit and the simulation in Chinese. [Release preparation](docs/release-workshop.md) explains how the Workshop text is generated from these two READMEs.

## Optional tools for developers

- [M1 progress and financial roadmap](docs/finance-handoff.md#m1) (Chinese) lists the five steps, offline results and remaining in-game checks. Milestones M1–M9 target the default X4 package. The web interface will follow after in-game acceptance.
- [Local companion and read-only API](live/README.md) · The companion requires the separate `-WithWeb` build and an explicit in-game connection. HTTP and MCP analysis tools can read the market but cannot place trades. The web desk supports trading. Neither can move funds to or from the game wallet.
- [Offline scenario lab](lab/index.html) · Try a scripted war, shortages and trading with a practice account in your browser. The lab operates independently of your save.
- [Tests and engineering notes](docs/exchange-engineering.md#verify) · Use `.\tools\verify.ps1 -GameOnly` for offline checks. Add `-GamePath`, `-LuaPrefix` and `-NativeUi` to include local game definitions and menu tests. Gameplay and save migration still need in-game testing.
