// polyfill.js: runs before anything else (index.js imports it first).
// quick-crypto gives `crypto.getRandomValues` and `Buffer`, which tweetnacl (iOS wallet deeplinks)
// reads at load; Privy's polyfills follow, as its installation guide orders them.
import { install } from 'react-native-quick-crypto'

install()

require('@privy-io/expo/polyfills')
