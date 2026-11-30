import{defineConfig}from'playwright/test';import base from'./playwright.company-lookup.config.js';
export default defineConfig({...base,testMatch:['client-export.spec.js','client-company-lookup.spec.js'],outputDir:'test-results-customer-data',timeout:60000});
