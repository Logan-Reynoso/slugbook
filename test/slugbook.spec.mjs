import {test,expect} from '@playwright/test';
test('mobile demo sign-in, create group, publish and save, sign out',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await page.getByRole('button',{name:'Sign in as wave'}).click();
 const nonce=Date.now();
 await page.getByLabel('Group name',{exact:true}).fill('Demo lab '+nonce);
 await page.getByRole('button',{name:'Create group'}).click();
 await expect(page.getByRole('heading',{name:'Demo lab '+nonce,exact:true})).toBeVisible();
 await page.getByLabel('Post to').selectOption({label:'Demo lab '+nonce});
 await page.getByLabel('Write a post').fill('A new lab note '+nonce);
 await page.getByRole('button',{name:'Publish'}).click();
 const card=page.getByRole('article').filter({hasText:'A new lab note '+nonce});
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Save post'}).click();
 await page.getByRole('button',{name:'Saved posts'}).click();
 await expect(card).toBeVisible();
 await card.getByLabel('Add a comment').fill('Synthetic browser note');
 await card.getByRole('button',{name:'Comment',exact:true}).click();
 await expect(card.getByText('Synthetic browser note')).toBeVisible();
 await page.getByRole('button',{name:'Sign out (wave)'}).click();
 await page.reload();
 await expect(page.getByRole('button',{name:'Sign in as wave'})).toBeVisible();
});

test('desktop keyboard navigation, filtered feed, and saved post survive reload',async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.goto('/');
 await page.getByRole('button',{name:'Sign in as fern'}).press('Enter');
 const article=page.getByRole('article').filter({hasText:'Found a quiet bench'});
 await expect(article).toBeVisible();
 await expect(page.getByRole('complementary')).toBeVisible();
 await page.getByRole('button',{name:'Saved posts'}).press('Enter');
 await expect(page.getByRole('status')).toContainText('No posts match');
 await page.getByRole('button',{name:'All posts'}).press('Enter');
 await article.getByRole('button',{name:'Save post'}).press('Enter');
 await expect(article.getByRole('button',{name:'Saved',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByLabel('Filter feed by group').selectOption({label:'Trail Notes'});
 await expect(article).toBeVisible();
 await page.reload();
 await page.getByRole('button',{name:'Saved posts'}).press('Enter');
 await expect(article).toBeVisible();
});

test('failed feed requests have a retry without inventing an empty feed',async({page})=>{
 await page.route('**/api/groups',route=>route.fulfill({status:500,json:{error:'Demo service unavailable'}}),{times:1});
 await page.goto('/');
 await page.getByRole('button',{name:'Sign in as wave'}).click();
 await expect(page.getByRole('alert')).toContainText('Demo service unavailable');
 await expect(page.getByText('No posts match this view.')).toHaveCount(0);
 await page.getByRole('button',{name:'Retry feed'}).click();
 await expect(page.getByRole('article').filter({hasText:'Found a quiet bench'})).toBeVisible();
});
