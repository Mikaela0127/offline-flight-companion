require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

# Local Expo module (modules/heading-sensor), linked by Expo autolinking.
Pod::Spec.new do |s|
  s.name           = 'HeadingSensor'
  s.version        = package['version']
  s.summary        = 'Fused device-motion heading with an accuracy estimate'
  s.description    = 'CoreMotion attitude in a magnetic-north frame, plus the CLHeading accuracy estimate.'
  s.license        = 'MIT'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreMotion', 'CoreLocation'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.swift'
end
