// Sign release builds with our own keystore instead of the debug one, so a
// release APK can be published and later versions install over it.
// Lives here, not in android/app/build.gradle, because android/ is regenerated
// by `expo prebuild --clean`.
//
// The keystore and its passwords never go in the repo. Put these in
// ~/.gradle/gradle.properties on the machine that builds:
//   SMARTHOME_UPLOAD_STORE_FILE=/absolute/path/to/smarthome-release.keystore
//   SMARTHOME_UPLOAD_KEY_ALIAS=smarthome
//   SMARTHOME_UPLOAD_STORE_PASSWORD=...
//   SMARTHOME_UPLOAD_KEY_PASSWORD=...
// Without them, release builds fall back to the debug key, as before.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// withReleaseSigning';

const SIGNING_CONFIG = `
        release { ${MARKER}
            if (project.hasProperty('SMARTHOME_UPLOAD_STORE_FILE')) {
                storeFile file(SMARTHOME_UPLOAD_STORE_FILE)
                storePassword SMARTHOME_UPLOAD_STORE_PASSWORD
                keyAlias SMARTHOME_UPLOAD_KEY_ALIAS
                keyPassword SMARTHOME_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, cfg => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes(MARKER)) return cfg;

    // Add a `release` signing config after the generated `debug` one.
    gradle = gradle.replace(
      /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/,
      `$1${SIGNING_CONFIG}`,
    );

    // Point the release build type at it when the keystore is configured.
    gradle = gradle.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig project.hasProperty('SMARTHOME_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
    );

    if (!gradle.includes(MARKER) || !gradle.includes('signingConfigs.release')) {
      throw new Error('withReleaseSigning: android/app/build.gradle did not have the expected shape');
    }
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
