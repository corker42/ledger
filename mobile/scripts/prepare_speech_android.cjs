// Use two Gradle packaging passes. Without splits the React Native plugin filters ALL
// native libraries by reactNativeArchitectures, including libs it marks pickFirst.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const gradle = path.join(root,'android/app/build.gradle');
const app = JSON.parse(fs.readFileSync(path.join(root,'app.json'),'utf8')).expo;
if (app.android.package!=='com.taizhang.dayprint'||!Number.isInteger(app.android.versionCode)||app.android.versionCode<23) {
  throw Error('Expected the unified Dayprint project (Android versionCode >= 23).');
}
const data = fs.readFileSync(gradle,'utf8');
const marker = '// Dayprint voice ABIs';
if (!data.includes("namespace 'com.taizhang.dayprint'")) throw Error('Unexpected application ID');
if (!data.includes(marker)) {
  fs.appendFileSync(gradle,'\n'+marker+`
if (project.findProperty('ledgerPhone') == 'true') {
  android {
    splits {
      abi {
        enable true
        reset()
        include 'arm64-v8a', 'x86_64'
        universalApk false
      }
    }
  }
}
`);
}
console.log('Use -PledgerPhone=true for per-ABI APKs. Omit for a dual-ABI universal APK.');
