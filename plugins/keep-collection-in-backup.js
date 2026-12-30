const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const fs = require('fs'); const path = require('path');

// expo-secure-store's own rules list only what to include, which would leave the collection out of Android's
// backup and phone-to-phone transfer. These rules leave out one thing, the encrypted key, and keep everything else.
const SKIP = '<exclude domain="sharedpref" path="SecureStore"/>\n    <exclude domain="sharedpref" path="SecureStore.xml"/>';
const FILES = {
  'collection_backup_rules.xml': `<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content>\n    ${SKIP}\n</full-backup-content>\n`,
  'collection_extraction_rules.xml': `<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n  <cloud-backup>\n    ${SKIP}\n  </cloud-backup>\n  <device-transfer>\n    ${SKIP}\n  </device-transfer>\n</data-extraction-rules>\n`,
};
module.exports = (config) => {
  config = withDangerousMod(config, ['android', (c) => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml'); fs.mkdirSync(dir, { recursive: true });
    for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(dir, name), text);
    return c;
  }]);
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.$['android:allowBackup'] = 'true'; app.$['android:fullBackupContent'] = '@xml/collection_backup_rules'; app.$['android:dataExtractionRules'] = '@xml/collection_extraction_rules';
    return c;
  });
};
