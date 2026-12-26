Pod::Spec.new do |s|
  s.name = 'TogetherCrypto'
  s.version = '0.1.0'
  s.summary = 'Native Curve25519 and SHA-256 for Persistence Together'
  s.description = s.summary
  s.license = { :type => 'Proprietary' }
  s.author = 'Evans Software Solutions Limited'
  s.homepage = 'https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => s.homepage }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CryptoKit'
  s.swift_version = '5.9'
  s.source_files = '**/*.swift'
end
