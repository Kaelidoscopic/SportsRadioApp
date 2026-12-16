# SyncLink development on another Windows PC

Run PowerShell from the clone root. The published 0.4.0 baseline is
`14d937517747ac76921dc5a8a323e27b21cfbda1`. Earlier staging notes describing
unpublished changes predate this commit. Keep production on main (0.3.1).

## Start or resume

```powershell
git status -sb
git fetch origin
# Only switch with a clean working tree
git switch codex/hosted-staging
git log --oneline --left-right HEAD...origin/codex/hosted-staging
git pull --ff-only origin codex/hosted-staging
git rev-parse HEAD
node -v
npm -v
node -e "require('node:sqlite')"
npm --prefix server ci
npm --prefix client ci
npm --prefix desktop ci --ignore-scripts
```

Use Node 24 (tested 24.19.0 with npm 11.17.0). SQLite is built in.
Desktop is optional. The command above supports tests only. For Electron
runtime work use the [desktop guide](windows-broadcaster.md).
Repeat ci when lockfiles change. Stop if histories diverge and reconcile
your work before continuing. At handoff, review git status and diffs,
share only reviewed commits via the agreed staging branch when authorized,
and record the SHA. Uncommitted edits stay on one PC.

## Local web development

For basic UI work use a clean shell with no inherited deployment settings
or production dotenv files. Run these in separate terminals.

```powershell
# Terminal 1. Disposable database, pairing disabled by default.
$env:SPORTSYNC_DB_PATH = ':memory:'
node server/index.js
```

```powershell
# Terminal 2
$env:VITE_BACKEND_URL = 'http://localhost:5000'
npm --prefix client run dev -- --host localhost
```

Open the printed localhost URL. Stop both with Ctrl+C. The ordinary API
uses the "production" code path locally and listens on all interfaces.
Use only on a trusted network with inbound access blocked. Use dummy data.
For persistence use a new private absolute SPORTSYNC_DB_PATH outside the
clone instead. ADMIN_PIN is optional for admin features. VITE_FRONTEND_URL
can override the public UI address. Never put credentials in VITE_*.

## Android TV

Install Android Studio with SDK Platform 36, Build Tools 36.0.0 and
Platform Tools. Check SDK Manager for the actual SDK directory on each PC.
API 37 alone is insufficient. Use the bundled JDK (tested JBR 25, Java
source level 17) and repository Gradle 9.3.1 wrapper. Adjust both paths
below if needed. Set these in each new build shell.

```powershell
$env:JAVA_HOME = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
$env:ANDROID_HOME = Join-Path $HOME 'AppData\Local\Android\Sdk'
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
java -version
adb version
Test-Path "$env:ANDROID_HOME\platforms\android-36\android.jar"
```

These changes last only for this PowerShell session. Confirm Java and ADB
report their versions and the SDK check returns True. No device is needed.
Then build from the clone root.

```powershell
Push-Location tv-android
try {
  .\gradlew.bat :app:testDebugUnitTest :app:testStagingUnitTest :app:assembleDebug :app:assembleStaging :app:lintDebug :app:lintStaging :test-player:assembleDebug
} finally { Pop-Location }
```

If tv-android/local.properties exists, check that sdk.dir points to this
machine's SDK. Use forward slashes and escape the drive colon with a backslash.
Open tv-android in Studio and select its bundled Gradle JDK.
Reports are under app/build/reports and APKs under app/build/outputs/apk.
Debug contains production endpoints. Build only. Staging uses a separate
app ID. Each machine may generate a different debug signing key.

## Web checks and isolated staging

```powershell
npm --prefix server test
npm --prefix desktop test
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
# In a fresh disposable shell, build against the checked-in placeholders
$cfg = Get-Content -Raw config/staging.json | ConvertFrom-Json
$env:VITE_DEPLOYMENT_ENV = 'staging'
$env:VITE_STAGING_DEPLOYMENT_ID = $cfg.deploymentId
$env:VITE_BACKEND_URL = $cfg.backendUrl
$env:VITE_STAGING_FRONTEND_URL = $cfg.frontendUrl
npm --prefix client run build:staging
```

Backend integration tests need loopback sockets. Close the staging shell
before normal development. The .invalid origins support offline builds only.
For pairing use [the staging runbook](pairing-staging-runbook.md).
The dedicated npm --prefix server run start:staging launcher sets
SPORTSYNC_ENVIRONMENT=staging and skips dotenv. Supply through its environment

- SPORTSYNC_BIND_HOST=127.0.0.1 and PORT (e.g. 5051) behind local HTTPS
- SPORTSYNC_DEPLOYMENT_ID and SPORTSYNC_STAGING_FRONTEND_URL matching the client
- SPORTSYNC_DURABLE_STORAGE_ROOT (existing absolute private directory) and
  SPORTSYNC_DB_PATH (separate absolute SQLite file inside it)
- SPORTSYNC_DEVICE_PAIRING_STORAGE_ACK=true after checking storage and
  SPORTSYNC_DEVICE_PAIRING_ENABLED=true for pairing
- SPORTSYNC_SESSION_SECRET generated once per isolated instance from 32
  random bytes encoded as 64 lowercase hex characters, stored privately

Do not reuse the old LAN IP, expired certificates, visualization paths,
DPAPI files, databases, keystores or production settings. Keep secrets
outside the checkout. Ignore rules in .git/info/exclude only affect one clone.
Check private paths with `git check-ignore -v -- <path>` on each computer.
Review `git diff --cached` before committing. Only share dotenv templates.
Live pairing requires dedicated HTTPS origins and matching deployment
identity across all three components. No deployment is part of setup.
