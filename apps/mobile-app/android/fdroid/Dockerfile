FROM registry.gitlab.com/fdroid/fdroidserver:buildserver

# Switch to root to install packages
USER root

# Install required tools
RUN apt-get update && apt-get install -y \
    wget \
    unzip \
    && rm -rf /var/lib/apt/lists/*

# Install Temurin JDK 17
RUN mkdir -p /opt/jdk-17 && \
    wget -q https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.13%2B11/OpenJDK17U-jdk_x64_linux_hotspot_17.0.13_11.tar.gz -O /tmp/jdk17.tar.gz && \
    tar -xzf /tmp/jdk17.tar.gz -C /opt/jdk-17 --strip-components=1 && \
    rm /tmp/jdk17.tar.gz

ENV JAVA_HOME=/opt/jdk-17
ENV PATH=$JAVA_HOME/bin:$PATH

# Set Android SDK environment variables
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH=$PATH:$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$ANDROID_SDK_ROOT/platform-tools

# Install the Android SDK owned by vagrant in one RUN
RUN mkdir -p $ANDROID_SDK_ROOT/cmdline-tools/latest && \
    wget -q https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -O /tmp/cmdline-tools.zip && \
    unzip -q /tmp/cmdline-tools.zip -d /tmp/cmdline-tools && \
    mv /tmp/cmdline-tools/cmdline-tools/* $ANDROID_SDK_ROOT/cmdline-tools/latest/ && \
    rm -rf /tmp/cmdline-tools.zip /tmp/cmdline-tools && \
    (yes | sdkmanager --licenses || true) && \
    sdkmanager \
        "platform-tools" \
        "platforms;android-37.0" \
        "build-tools;37.0.0" \
        "build-tools;36.0.0" \
        "ndk;28.0.12433566" \
        "cmake;3.22.1" && \
    chown -R vagrant:vagrant $ANDROID_SDK_ROOT
