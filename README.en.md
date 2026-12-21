# X4 Markets - Exchange

[简体中文](README.md) · **English** · 1.21 · [Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3859571700&l=english)

<!-- workshop:start -->
A shipyard has twenty hulls on order and no Hull Parts. Do you back the supplier, short the shipyard or deliver the missing cargo yourself?

**X4 Markets** brings stocks, indices, forex and commodity futures into the universe you are playing. Factory stocks, production, ship deliveries, shipping losses and changes of sector control all feed into prices. A war can fill a weapons factory's order book while cutting a haulier's route in half. Trade from your cockpit or fly out and check the story yourself.

## Your first trade

1. Expand the top bar and click the bar chart beside Map. You can also choose **X4 Markets** in Ship or Docked Interaction, or right-click a known ship or station on the map.
2. New accounts start with **0 Cr**. Open **Banking → Transfers**, choose Deposit, enter an amount, press Enter, review it and confirm. All wallet transfers take place in the game.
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

This screenshot shows 1.17. In **1.21**, pick a symbol on the left and manage positions, orders and fills below the chart. Read the pricing breakdown, news and company profile below the order ticket without losing your place in the portfolio. Rankings and Factions now sit where the web button appears in this image.

- **Factions → Compare factions** puts two radar charts on a common scale. Compare fleets, territory, workers, production, shipyards, logistics, inventory, market cap, facilities and estimated wealth. Check the figures below the charts. Only large gaps use gain and loss colours.
- **Rankings → Rich list** shows your next rival and the distance to a faction’s estimated wealth. Inspect a founder’s company ties, position and investment approach. Sovereign, support, central bank, defence and supply desks have separate mandates. Disclosures refresh every ten game minutes.

As of 1.20, X4’s top menu stays visible on every exchange page. Click Map to check a battle, then use the bar chart beside it to return. Switching menus discards unconfirmed previews. Open positions and orders remain subject to the usual trading rules.

![Three-column trading desk in X4 1.17](docs/gallery/trading-117.jpg)

## Installing from source

With X4 closed, run `./tools/package-exchange.ps1` in PowerShell 7.2 or later. Unzip `dist/x4m_exchange-research.zip` into the game's `extensions` directory. The file `extensions/x4m_exchange/content.xml` should sit one level below `extensions`. Enable **X4 Markets - Exchange** in Extensions, restart X4 and check for **1.21** on the trading desk. Use only one copy of the exchange per installation.

The [player guide](extension/README.md) and [model notes](docs/market-118.md) cover trading hours, settlement, credit and the simulation in Chinese. [Release preparation](docs/release-workshop.md) explains how the Workshop text is generated from these two READMEs.

## Optional tools for developers

- [Financial model and supply chain valuation plan](docs/finance-handoff.md) (Chinese) covers proposed mechanics, sample evidence, development milestones, save migration and acceptance tests.
- [Local companion and read-only API](live/README.md) · The companion requires the separate `-WithWeb` build and an explicit in-game connection. HTTP and MCP analysis tools can read the market but cannot place trades. The web desk supports trading. Neither can move funds to or from the game wallet.
- [Offline scenario lab](lab/index.html) · Try a scripted war, shortages and trading with a practice account in your browser. The lab operates independently of your save.
- [Tests and engineering notes](docs/exchange-engineering.md) · The test harness exercises the game scripts and UI offline. Gameplay and save migration still need in-game testing.
