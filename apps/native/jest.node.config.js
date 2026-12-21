/**
 * Fast plain-node jest config for tests on pure helpers that do not
 * import from `react-native` / `expo-*`. The default `jest-expo` config
 * runs these too, but this subset has no native setup and gives a quick
 * feedback loop.
 *
 * Match only the `__tests__` folders whose files are safe to run in a
 * plain node context (no JSX, no native modules).
 */

module.exports = {
  testEnvironment: "node",
  transform: {
    "^.+\\.(ts|tsx|js|jsx)$": [
      "babel-jest",
      { presets: ["babel-preset-expo"] },
    ],
  },
  testMatch: [
    "**/src/utils/__tests__/hymn-of-day.test.ts",
    "**/src/utils/__tests__/hymn-sheet.test.ts",
    "**/src/utils/__tests__/share-hymn.test.ts",
    "**/src/data/repositories/__tests__/search-helpers.test.ts",
  ],
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "json"],
};
