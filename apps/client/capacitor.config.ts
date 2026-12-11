interface CapacitorConfig {
  appId: string
  appName: string
  webDir: string
  server: {
    androidScheme: 'http' | 'https'
    cleartext: boolean
  }
  ios: {
    contentInset: 'automatic' | 'scrollableAxes' | 'never' | 'always'
    allowsLinkPreview: boolean
  }
  android: {
    allowMixedContent: boolean
    backgroundColor: string
  }
}

const config: CapacitorConfig = {
  appId: 'com.monopoly8p.app',
  appName: '环游大富翁8P',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // For local ws:// testing, temporarily set cleartext to true. HTTPS mixed-content rules still apply.
    cleartext: false,
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0b1020',
  },
}

export default config
