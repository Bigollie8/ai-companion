// Reanimated 4 runs its JS implementation under Jest; the resolver in package.json picks
// the non-native worklets/reanimated modules. setUpTests adds the toHaveAnimatedStyle matchers.
require("react-native-reanimated").setUpTests();
