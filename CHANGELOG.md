# Changelog

All notable changes to the CoreUI Input Mask packages are documented here.
The four packages (`@coreui/input-mask`, `@coreui/react-input-mask`,
`@coreui/vue-input-mask`, `@coreui/angular-input-mask`) are versioned and
released together.

## 0.1.0 (unreleased)

First release.

- `createMask()` masks an `<input>` you already have with a fixed pattern,
  custom `tokens` and an optional `maskPlaceholder`, and reports `formatted`,
  `raw` and `complete`. `format()` and `unformat()` work without a DOM.
- `listMask()` for a list of patterns, `regexpMask()` for a regular expression,
  `numberMask()` for numbers and currency amounts and `dateMask()` for dates and
  times, with an ISO raw value.
- Masks from `data-coreui-input-mask` attributes with `initInputMasks()`,
  `@coreui/input-mask/auto` or one script tag, with types for the globals.
- React hook `useInputMask`, Vue composable `useInputMask` and directive
  `vInputMask`, and the Angular directive `cInputMask` for Reactive,
  template-driven and Signal Forms.
