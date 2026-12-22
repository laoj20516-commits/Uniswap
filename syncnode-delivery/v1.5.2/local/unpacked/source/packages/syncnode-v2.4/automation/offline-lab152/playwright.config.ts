import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',webServer:{command:'node dist/server.js',url:'http://127.0.0.1:18782',env:{PORT:'18782',LAB_DB:':memory:',LAB_TEST_CLOCK:'1'}},workers:1,use:{baseURL:'http://127.0.0.1:18782'}});
