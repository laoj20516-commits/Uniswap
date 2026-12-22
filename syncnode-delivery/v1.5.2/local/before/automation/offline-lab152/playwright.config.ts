import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',webServer:{command:'node dist/server.js',url:'http://127.0.0.1:8080',env:{LAB_DB:':memory:'}},use:{baseURL:'http://127.0.0.1:8080'}});
