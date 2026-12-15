import process from 'node:process';
import metro from 'expo/metro-config.js';

const config = metro.getDefaultConfig(import.meta.dirname);
// Expo inlines this flag in production. Never reuse an opt-in transform
// when exporting a default Android bundle from the same checkout.
const demo = process.env.EXPO_PUBLIC_ARC_REVIEW_DEMO === '1';
config.cacheVersion += demo ? '-arc-demo-on' : '-arc-demo-off';

export default config;
