[CmdletBinding()]
param(
  [ValidateSet("dev", "prod")]
  [string]$Variant = "dev",

  [ValidateSet("arm64-v8a", "x86_64")]
  [string]$Arch = "arm64-v8a",

  [switch]$Prebuild
)

$ErrorActionPreference = "Stop"

$mobileDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$repoRoot = (Resolve-Path (Join-Path $mobileDir "..\..")).Path
$androidDir = Join-Path $mobileDir "android"
$cxxRoot = "C:\Android\cxx"

$env:ANDROID_HOME = "C:\Android\sdk"
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\"
$env:GRADLE_USER_HOME = "C:\Android\gradle-home"
$env:APP_VARIANT = $Variant

Write-Host "==> Variant: $Variant | Arch: $Arch | Prebuild: $($Prebuild.IsPresent)" -ForegroundColor Cyan

function Ensure-Junction {
  param(
    [string]$LinkPath,
    [string]$TargetPath
  )
  if (-not (Test-Path $TargetPath)) {
    Write-Warning "Hedef bulunamadi, junction atlandi: $TargetPath"
    return
  }
  if (Test-Path $LinkPath) {
    $item = Get-Item $LinkPath -Force
    if ($item.LinkType -eq "Junction") {
      return
    }
    Write-Warning "Mevcut yol junction degil, dokunulmadi: $LinkPath"
    return
  }
  New-Item -ItemType Junction -Path $LinkPath -Target $TargetPath | Out-Null
  Write-Host "    Junction olusturuldu: $LinkPath -> $TargetPath" -ForegroundColor DarkGray
}

function Ensure-CxxJunctions {
  if (-not (Test-Path $cxxRoot)) {
    New-Item -ItemType Directory -Path $cxxRoot -Force | Out-Null
  }
  $buildDir = Join-Path $cxxRoot "build"
  if (-not (Test-Path $buildDir)) {
    New-Item -ItemType Directory -Path $buildDir -Force | Out-Null
  }

  $pkgMap = @{
    "worklets-pkg"   = @("apps\mobile\node_modules\react-native-worklets", "node_modules\react-native-worklets")
    "reanimated-pkg" = @("apps\mobile\node_modules\react-native-reanimated", "node_modules\react-native-reanimated")
    "nitro-pkg"      = @("node_modules\react-native-nitro-modules", "apps\mobile\node_modules\react-native-nitro-modules")
    "mmkv-pkg"       = @("node_modules\react-native-mmkv", "apps\mobile\node_modules\react-native-mmkv")
    "screens-pkg"    = @("node_modules\react-native-screens", "apps\mobile\node_modules\react-native-screens")
    "expo-core-pkg"  = @("node_modules\expo-modules-core", "apps\mobile\node_modules\expo-modules-core")
    "gesture-pkg"    = @("apps\mobile\node_modules\react-native-gesture-handler", "node_modules\react-native-gesture-handler")
  }

  foreach ($entry in $pkgMap.GetEnumerator()) {
    $resolved = $null
    foreach ($rel in $entry.Value) {
      $candidate = Join-Path $repoRoot $rel
      if (Test-Path $candidate) {
        $resolved = $candidate
        break
      }
    }
    if ($resolved) {
      Ensure-Junction -LinkPath (Join-Path $cxxRoot $entry.Key) -TargetPath $resolved
    }
  }
}

function Patch-GradleProperties {
  $propsPath = Join-Path $androidDir "gradle.properties"
  if (-not (Test-Path $propsPath)) {
    throw "gradle.properties bulunamadi: $propsPath"
  }
  $content = Get-Content $propsPath -Raw

  if ($content -match "(?m)^org\.gradle\.jvmargs=.*$") {
    $content = [regex]::Replace(
      $content,
      "(?m)^org\.gradle\.jvmargs=.*$",
      "org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8 -Djava.net.preferIPv4Stack=true"
    )
  } else {
    $content = $content.TrimEnd() + "`norg.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8 -Djava.net.preferIPv4Stack=true`n"
  }

  if ($content -notmatch "(?m)^android\.overridePathCheck=true$") {
    $content = $content.TrimEnd() + "`n`n# Allow non-ASCII Windows user path`nandroid.overridePathCheck=true`n"
  }

  [System.IO.File]::WriteAllText($propsPath, $content, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "    gradle.properties guncellendi." -ForegroundColor DarkGray
}

function Patch-RootBuildGradle {
  $gradlePath = Join-Path $androidDir "build.gradle"
  if (-not (Test-Path $gradlePath)) {
    throw "build.gradle bulunamadi: $gradlePath"
  }
  $content = Get-Content $gradlePath -Raw
  if ($content -match "C:/Android/cxx/build") {
    Write-Host "    build.gradle zaten C:/Android/cxx/build yonlendirmesini iceriyor." -ForegroundColor DarkGray
    return
  }

  $cxxSnippet = @'

subprojects { sub ->
  if (sub.name == "app") {
    sub.layout.buildDirectory.set(file("C:/Android/cxx/build/app"))
  }
  def cxxMap = [
    "react-native-worklets": "worklets-pkg",
    "react-native-reanimated": "reanimated-pkg",
    "react-native-nitro-modules": "nitro-pkg",
    "react-native-mmkv": "mmkv-pkg",
    "react-native-screens": "screens-pkg",
    "expo-modules-core": "expo-core-pkg",
    "react-native-gesture-handler": "gesture-pkg",
  ]
  if (cxxMap.containsKey(sub.name)) {
    def pkgDir = cxxMap[sub.name]
    sub.layout.buildDirectory.set(file("C:/Android/cxx/build/${sub.name}"))
    sub.afterEvaluate {
      if (sub.hasProperty("android")) {
        if (sub.name == "react-native-worklets" || sub.name == "react-native-reanimated") {
          sub.android.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_DISABLE_PRECOMPILE_HEADERS=ON")
        }
        def cmakeFile = file("C:/Android/cxx/${pkgDir}/android/CMakeLists.txt")
        if (sub.name != "react-native-gesture-handler" && cmakeFile.exists()) {
          sub.android.externalNativeBuild.cmake.path = cmakeFile
        }
        sub.android.externalNativeBuild.cmake.buildStagingDirectory = file("C:/Android/cxx/${pkgDir}-build")
      }
    }
  }
}
'@

  [System.IO.File]::WriteAllText($gradlePath, ($content.TrimEnd() + "`n" + $cxxSnippet), (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "    build.gradle C:/Android/cxx yonlendirmesi eklendi." -ForegroundColor DarkGray
}

$asciiRepo = "C:\Android\sd"
if (-not (Test-Path $asciiRepo)) {
  cmd /c "mklink /J `"$asciiRepo`" `"$repoRoot`"" | Out-Null
}
$asciiGesture = "C:\Android\g"
if (-not (Test-Path $asciiGesture)) {
  $ghTarget = Join-Path $mobileDir "node_modules\react-native-gesture-handler"
  if (Test-Path $ghTarget) { cmd /c "mklink /J `"$asciiGesture`" `"$ghTarget`"" | Out-Null }
}
$asciiMobileDir = Join-Path $asciiRepo "apps\mobile"
$asciiAndroidDir = Join-Path $asciiMobileDir "android"

Push-Location $asciiMobileDir
try {
  if ($Prebuild) {
    Write-Host "==> Expo prebuild calistiriliyor (ASCII yol: $asciiMobileDir)..." -ForegroundColor Cyan
    npx expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) {
      throw "expo prebuild basarisiz (exit $LASTEXITCODE)"
    }
    Ensure-CxxJunctions
    Patch-GradleProperties
    Patch-RootBuildGradle
    $appGradle = Join-Path $asciiAndroidDir "app\build.gradle"
    $appText = [System.IO.File]::ReadAllText($appGradle)
    if ($appText -notmatch 'generateAutolinkingNewArchitectureFiles') {
      $appText = $appText.Replace('android {', "android {`n    externalNativeBuild { cmake { buildStagingDirectory = file(`"C:/Android/c`") } }")
      $appText += @'

tasks.matching { it.name == "generateAutolinkingNewArchitectureFiles" }.configureEach {
  doLast {
    def f = layout.buildDirectory.file("generated/autolinking/src/main/jni/Android-autolinking.cmake").get().asFile
    if (f.exists()) {
      f.text = f.text
        .replaceAll(/C:\/Users\/[^\/]+\/Documents\/GitHub\/spor-defteri/, "C:/Android/sd")
        .replace("C:/Android/sd/apps/mobile/node_modules/react-native-gesture-handler", "C:/Android/g")
    }
  }
}
'@
      [System.IO.File]::WriteAllText($appGradle, $appText, (New-Object System.Text.UTF8Encoding($false)))
    }
  } else {
    Ensure-CxxJunctions
  }

  $gradlew = Join-Path $asciiAndroidDir "gradlew.bat"
  if (-not (Test-Path $gradlew)) {
    throw "gradlew.bat bulunamadi. Once -Prebuild ile calistirin."
  }

  Write-Host "==> Gradle assembleDebug ($Arch) baslatiliyor (ASCII yol: $asciiAndroidDir)..." -ForegroundColor Cyan
  Push-Location $asciiAndroidDir
  try {
    & $gradlew assembleDebug "-PreactNativeArchitectures=$Arch"
    if ($LASTEXITCODE -ne 0) {
      throw "gradlew assembleDebug basarisiz (exit $LASTEXITCODE)"
    }
  } finally {
    Pop-Location
  }

  $apkPath = Join-Path $androidDir "app\build\outputs\apk\debug\app-debug.apk"
  if (Test-Path $apkPath) {
    $apk = Get-Item $apkPath
    $sizeMb = [math]::Round($apk.Length / 1MB, 2)
    Write-Host "==> APK hazir: $($apk.FullName) ($sizeMb MB)" -ForegroundColor Green
  } else {
    Write-Warning "APK beklenen konumda bulunamadi: $apkPath"
  }
} finally {
  Pop-Location
}
