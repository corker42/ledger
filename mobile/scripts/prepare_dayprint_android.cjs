// Run after Expo prebuild in a short, disposable Windows copy of this app.
const {existsSync,readFileSync,writeFileSync}=require('node:fs');
const {join,resolve}=require('node:path');

const project=resolve(__dirname,'..');
const appId=JSON.parse(readFileSync(join(project,'app.json'),'utf8')).expo.android?.package;
if(appId!=='com.taizhang.dayprint') throw Error('Only for the separate Dayprint build.');
const normalize=p=>resolve(p).replaceAll('\\','/');
const staging=normalize(join(project,'..','cx'));
const cache=process.argv[2]?normalize(process.argv[2]):null;
if (![normalize(project),staging,cache].filter(Boolean).every(p=>/^[A-Za-z]:\/[a-zA-Z0-9._/-]+$/.test(p))) {
  throw Error('Use short ASCII paths, e.g. C:/tz21day/m.');
}
if(cache&&!existsSync(cache)) throw Error('The supplied local Maven repository is missing.');
const root=join(project,'android','build.gradle');
const app=join(project,'android','app','build.gradle');
const read=file=>readFileSync(file,'utf8').replaceAll('\r\n','\n');
let base=read(root), moduleBuild=read(app);
const ns="    namespace 'com.taizhang.dayprint'";
const config="    defaultConfig {";
if(!moduleBuild.includes(ns)||!moduleBuild.includes(config))throw Error('Run prebuild first and verify the app ID.');
const tag='// Dayprint Windows build';
if(base.includes(tag)||moduleBuild.includes(tag)||moduleBuild.includes('buildStagingDirectory')||base.includes('dayAndroidX')) {
  throw Error('Generated Gradle files already contain customizations. Start with a clean staging copy.');
}
const local=`allprojects {
  repositories {
    maven { url uri('C:/b/ledger-cache') }
    exclusiveContent {
      forRepository { maven { name = 'dayAndroidX'; url = uri('C:/b/ledger-cache') } }
      filter {
        includeModule('androidx.appcompat','appcompat')
        includeModule('androidx.exifinterface','exifinterface')
      }
    }
  }
}
project(':ledger-place') {
  configurations.configureEach {
    resolutionStrategy.force 'androidx.fragment:fragment:1.8.9','androidx.appcompat:appcompat:1.7.0','androidx.exifinterface:exifinterface:1.3.6','androidx.tracing:tracing:1.2.0','org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2','androidx.core:core-ktx:1.17.0'
  }
}
project(':expo') {
  configurations.configureEach {
    resolutionStrategy.force 'androidx.fragment:fragment:1.8.9','androidx.core:core-ktx:1.17.0','androidx.tracing:tracing:1.2.0'
  }
}`;
const shorten=`tasks.matching { it.name == 'generateAutolinkingNewArchitectureFiles' }.configureEach {
    doLast {
        def f = file("$buildDir/generated/autolinking/src/main/jni/Android-autolinking.cmake")
        if (f.exists()) f.text = f.text.replace('rngesturehandler_codegen_autolinked_build','hg').replace('rnscreens_autolinked_build','sc')
    }
}`;
base+='\n'+tag+'\n';
if(cache) base+=local.replaceAll('C:/b/ledger-cache',cache)+'\n';
moduleBuild=moduleBuild
  .replace(ns,"    externalNativeBuild { cmake { buildStagingDirectory = new File('"+staging+"') } }\n"+ns)
  .replace(config,config+'\n        externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250" } }');
moduleBuild+='\n'+tag+'\n'+shorten+'\n';
writeFileSync(root,base);
writeFileSync(app,moduleBuild);
console.log('Dayprint • Windows path adjustments applied. Offline mirrors:',!!cache);
