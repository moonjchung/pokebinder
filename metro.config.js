const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('db', 'bin'); // the bundled card catalog and picture fingerprints
module.exports = config;
