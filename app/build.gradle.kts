plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "net.rscl.sunmoonscout"
    compileSdk = 36

    defaultConfig {
        applicationId = "net.rscl.sunmoonscout"
        minSdk = 26
        targetSdk = 36
        versionCode = (findProperty("testVersionCode") as String?)?.toInt() ?: 18
        versionName = (findProperty("testVersionName") as String?) ?: "1.17"
        // Where the app looks for new versions. Tests point this at a local server.
        buildConfigField("String", "UPDATE_URL", "\"${findProperty("testUpdateUrl") ?: "https://api.github.com/repos/robertosclee/sun-moon-scout/releases/latest"}\"")
    }

    // github: downloaded from GitHub Releases, updates itself.
    // play: for Google Play, which updates apps itself and forbids apps from doing it.
    flavorDimensions += "store"
    productFlavors {
        create("github") { dimension = "store" }
        create("play") { dimension = "store" }
    }

    // The release key is not in this repository. GitHub Actions gets it from the SIGNING_KEY secret.
    // Without it, release builds are unsigned. Android installs an update only when its key matches.
    val keyFile = System.getenv("SIGNING_KEY_FILE")
    signingConfigs {
        if (keyFile != null) create("release") {
            storeFile = file(keyFile)
            // Not a secret: the key file itself is what must stay private.
            storePassword = "sun-moon-scout"
            keyAlias = "release"
            keyPassword = "sun-moon-scout"
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.findByName("release") }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.webkit:webkit:1.14.0")
}
