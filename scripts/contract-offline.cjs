// Run only the selected local unit tests, with outbound connections disabled.
const deny = () => { throw new Error('Network access forbidden in contract fixtures') }
globalThis.fetch = deny
require('node:net').Socket.prototype.connect = deny
require('node:tls').connect = deny
require('node:dgram').Socket.prototype.send = deny
