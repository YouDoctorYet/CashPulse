# CashPulse Installation Guide

## macOS Installation

### Bypassing Gatekeeper (Required)

CashPulse for macOS is not code-signed. macOS Gatekeeper will block the app from opening if you double-click it. Follow these steps to open it:

1. Locate **CashPulse.dmg** in your Downloads folder.
2. Double-click the DMG to mount it.
3. Drag **CashPulse** to your Applications folder.
4. In your Applications folder, **do not double-click** CashPulse.
5. Instead, **right-click** (or Control-click) CashPulse and select **Open**.
6. A dialog will appear warning you the app is from an unidentified developer. Click **Open** to proceed.
7. CashPulse will launch. After the first open, you can double-click it normally in future sessions.

### macOS Versions Supported

- macOS 11 (Big Sur) or later
- Supports both Intel (x64) and Apple Silicon (arm64)

---

## Windows Installation

1. Locate **CashPulse-Setup.exe** in your Downloads folder.
2. Double-click **CashPulse-Setup.exe** to launch the installer.
3. If Windows SmartScreen shows a warning, click **More info** then **Run anyway**.
4. Follow the installer prompts. CashPulse will be installed and a shortcut placed on your Desktop and Start Menu.
5. Launch CashPulse from the Desktop shortcut or Start Menu.

### Windows Versions Supported

- Windows 10 or later (64-bit)

---

## First Launch

1. On first launch, you will be prompted to create an account or sign in with Google.
2. After signing in, click **Accounts** in the left sidebar to link your bank accounts via Plaid.
3. Your transaction history will sync automatically after linking.

## Auto-Updates

CashPulse checks for updates automatically when it starts. When an update is available, it downloads in the background. A banner will appear at the top of the app with a **Restart Now** button. Click it to apply the update, or dismiss it to install on the next app launch.

## Data Privacy

All your financial data is stored locally on your computer in an encrypted database. It is never uploaded to any cloud service. The only network requests CashPulse makes are to sync transaction data from your bank via Plaid and to authenticate your account via Firebase.
