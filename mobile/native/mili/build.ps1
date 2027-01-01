# Build from the mobile source root. Vendor modules have no host build scripts or native dependencies.
param(
  [Parameter(Mandatory=$true)] [string]$Work,
  [string]$Rustc='rustc',
  [string]$Ndk="$env:ANDROID_HOME\ndk\27.1.12297006"
)
$ErrorActionPreference='Stop'
$src=$PSScriptRoot
$tools=Join-Path $Ndk 'toolchains\llvm\prebuilt\windows-x86_64\bin'
if (!(Test-Path -LiteralPath "$tools\clang.exe")) {throw "Android NDK not found at $Ndk"}
function Invoke-CompileStep([string]$Exe, [string[]]$Options) {
    & $Exe @Options
    if($LASTEXITCODE -ne 0) {throw "$Exe failed with $LASTEXITCODE"}
}
$targets=@{'arm64-v8a'='aarch64-linux-android'; 'x86_64'='x86_64-linux-android'}
foreach($abi in @('arm64-v8a','x86_64')) {
  $target=$targets[$abi]
  $out=Join-Path $Work $abi
  $dest=Join-Path $src "..\..\modules\ledger-speech\android\src\main\jniLibs\$abi"
  New-Item -ItemType Directory -Path $out,$dest -Force | Out-Null
  $base=@('--target',$target,'--edition=2024','-Copt-level=3','-Cpanic=abort','-Ccodegen-units=1','-Crelocation-model=pic','--remap-path-prefix',"$src=/ledger/mili")
  $core=@('--extern',"chibi_core=$out\libchibi_core.rlib")
  $tts=@('--extern',"chibi_tts=$out\libchibi_tts.rlib")
  Invoke-CompileStep $Rustc ($base+@('--crate-type=rlib','--crate-name=chibi_core',"$src\vendor\chibi\core\src\lib.rs",'-o',"$out\libchibi_core.rlib"))
  Invoke-CompileStep $Rustc ($base+$core+@('--crate-type=rlib','--crate-name=chibi_tts',"$src\vendor\chibi\tts\src\lib.rs",'-o',"$out\libchibi_tts.rlib"))
  Invoke-CompileStep $Rustc ($base+$core+$tts+@('--crate-type=staticlib','--crate-name=ledger_voice','-Clto=fat',"$src\render.rs",'-o',"$out\libledger_voice.a"))
  $clang=@("--target=${target}24",'-O2','-fPIC','-Wall','-Wextra','-Werror','-fvisibility=hidden')
  Invoke-CompileStep "$tools\clang.exe" ($clang+@('-shared','-Wl,--gc-sections,--exclude-libs,ALL,-z,defs,-z,relro,-z,now,-z,max-page-size=16384,-soname,libledger_mili.so','-Wl,--build-id=sha1',"$src\bridge.c","$out\libledger_voice.a",'-ldl','-llog','-lm','-o',"$out\libledger_mili.so"))
  Invoke-CompileStep "$tools\llvm-strip.exe" @('--strip-unneeded',"$out\libledger_mili.so",'-o',"$dest\libledger_mili.so")
  Write-Output "$abi $((Get-Item -LiteralPath "$dest\libledger_mili.so").Length) bytes"
}
