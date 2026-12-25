# Changelog

## [2.8.0](https://github.com/avalon-app/core/compare/v2.7.0...v2.8.0) (2026-12-25)


### Features

* count only rejected teams in the proposal limit ([#35](https://github.com/avalon-app/core/issues/35)) ([70f0304](https://github.com/avalon-app/core/commit/70f0304a27c1cb067f408858a6f06636491b403b))

## [2.7.0](https://github.com/avalon-app/core/compare/v2.6.1...v2.7.0) (2026-12-18)


### Features

* add 11- and 12-player presets without Lancelot ([#33](https://github.com/avalon-app/core/issues/33)) ([af1cc2b](https://github.com/avalon-app/core/commit/af1cc2b8d6dd9652ac19e50bf2145cfa7f27fe40))

## [2.6.1](https://github.com/avalon-app/core/compare/v2.6.0...v2.6.1) (2026-12-17)


### Bug Fixes

* allow either sorcerer to be played alone ([#31](https://github.com/avalon-app/core/issues/31)) ([7e5b98d](https://github.com/avalon-app/core/commit/7e5b98db63a39ab2f15bd2037a8e2f0ad4b09e37))

## [2.6.0](https://github.com/avalon-app/core/compare/v2.5.0...v2.6.0) (2026-12-17)


### Features

* add the plot cards ([#29](https://github.com/avalon-app/core/issues/29)) ([fb08e9d](https://github.com/avalon-app/core/commit/fb08e9d3df4a09338957273e60f52905e793a791))

## [2.5.0](https://github.com/avalon-app/core/compare/v2.4.0...v2.5.0) (2026-12-17)


### Features

* add the messenger module and the ambush ([#27](https://github.com/avalon-app/core/issues/27)) ([9e95070](https://github.com/avalon-app/core/commit/9e95070e8bd78ad3939c19e5bb5362f4910e6f38))

## [2.4.0](https://github.com/avalon-app/core/compare/v2.3.0...v2.4.0) (2026-12-17)


### Features

* add the sorcerer and rogue modules ([#25](https://github.com/avalon-app/core/issues/25)) ([93c41e4](https://github.com/avalon-app/core/commit/93c41e46ff16a8c3bae06aec18e43a26b6ac3bcc))

## [2.3.0](https://github.com/avalon-app/core/compare/v2.2.0...v2.3.0) (2026-12-17)


### Features

* check loyalty with loyalty cards and add the trickster and troublemaker ([#23](https://github.com/avalon-app/core/issues/23)) ([ef41594](https://github.com/avalon-app/core/commit/ef415942fd3fc1a69a9bb5b1fa067dd91bddad8b))

## [2.2.0](https://github.com/avalon-app/core/compare/v2.1.0...v2.2.0) (2026-12-16)


### Features

* record quest cards by kind and add the first Big Box characters ([1965061](https://github.com/avalon-app/core/commit/196506166a133786927a2fb035eaa0fc4b2ba63a))
* record quest cards by kind and add the first Big Box characters ([a026073](https://github.com/avalon-app/core/commit/a026073d232c735b4dbba70d2ee84baaa7bbe6d3))

## [2.1.0](https://github.com/avalon-app/core/compare/v2.0.0...v2.1.0) (2026-10-16)


### Features

* let the Excalibur holder decide while quest cards are being played ([8fee19c](https://github.com/avalon-app/core/commit/8fee19c0a9d02b982eeccf9b3488b3429ea961a5))

## [2.0.0](https://github.com/avalon-app/core/compare/v1.1.0...v2.0.0) (2026-10-16)


### Features

* harden state transitions and apply Excalibur in the engine ([4a37985](https://github.com/avalon-app/core/commit/4a379855dec10d80a5f5ee8e4deab1dcf37c550f))
* redesign the engine as a pure, per-player game reducer ([4497232](https://github.com/avalon-app/core/commit/44972325126c765afd362b17467a06101df2e37b))


### BREAKING CHANGES

* The whole public API is replaced. CreateAvalon,
DefaultRuleForNumberOfPlayer, the Update*/Set* mutators, RecentTeam and the
T-prefixed types are removed in favour of createGame, createRule,
applyAction, the query functions and getPlayerView. Character keys, stage
names, rule fields and error codes changed, and Node >= 22 is required.
See "Migrating from 1.x" in the README.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## [1.1.0](https://github.com/avalon-app/core/compare/v1.0.0...v1.1.0) (2026-05-13)


### Features

* define first leader parameter in Create function for Avalon game ([f8af960](https://github.com/avalon-app/core/commit/f8af9601bb4401a9e82683adc47176df89c6710d))
* **errors:** implement AvalonError class and update error handling in game logic ([172203a](https://github.com/avalon-app/core/commit/172203ac57de1d6a1c1fab8a623b80683a8a774b))

## 1.0.0 (2026-05-13)


### Bug Fixes

* correct typos in property names and improve validation checks ([a969077](https://github.com/avalon-app/core/commit/a969077f0d102e374f8c7222952ce58cb291673b))


### Features

* add game rules and character visibility logic ([50a3a83](https://github.com/avalon-app/core/commit/50a3a834e5bf5d4ea6857b308b3ce284b2c87109))
