import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./test',use:{baseURL:'http://127.0.0.1:4325',launchOptions:{executablePath:process.env.CHROMIUM_PATH||undefined}},
 webServer:{command:'npm start',url:'http://127.0.0.1:4325',reuseExistingServer:false,
 env:{SLUGBOOK_DATABASE_URL:'',BOOK_FILE:join(mkdtempSync(join(tmpdir(),'slugbook-ui-')),'book.json')}},
});
