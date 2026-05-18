// @ts-check
const { test, expect } = require('@playwright/test');

const BASE = 'http://localhost:3000';

// Set up local mode before each test
async function setupLocalMode(page) {
  await page.goto(BASE);
  await page.evaluate(() => {
    localStorage.setItem('bible_app_local_mode', 'true');
    localStorage.setItem('bible_app_church_name', 'Test Church');
    localStorage.setItem('bible_app_anthropic_key', 'sk-test-key');
    // Clear any previous schedule
    localStorage.removeItem('bible_app_schedule');
    // Clear songs so defaults load fresh
    localStorage.removeItem('bible_app_songs');
  });
  await page.goto(`${BASE}/operator`);
  await page.waitForLoadState('networkidle');
}

// ── Songs Library ─────────────────────────────────────────────────────────────

test('Songs page loads with default hymns', async ({ page }) => {
  await setupLocalMode(page);
  await page.goto(`${BASE}/songs`);
  await expect(page.getByText('Songs Library')).toBeVisible();

  // Default songs should be present
  await expect(page.getByText('Amazing Grace')).toBeVisible();
  await expect(page.getByText('How Great Thou Art')).toBeVisible();
  await expect(page.getByText('Great Is Thy Faithfulness')).toBeVisible();
  await expect(page.getByText('Blessed Assurance')).toBeVisible();
});

test('Songs page: expand song to preview lyrics', async ({ page }) => {
  await setupLocalMode(page);
  await page.goto(`${BASE}/songs`);

  // Click Amazing Grace card to expand
  await page.getByText('Amazing Grace').first().click();
  await expect(page.getByText('Amazing grace! How sweet the sound')).toBeVisible();
  await expect(page.getByText('Verse 1').first()).toBeVisible();
});

test('Songs page: create a new song', async ({ page }) => {
  await setupLocalMode(page);
  await page.goto(`${BASE}/songs`);

  await page.getByRole('button', { name: '+ New song' }).click();
  await page.getByPlaceholder('Amazing Grace').fill('Test Worship Song');
  await page.getByPlaceholder('John Newton').fill('Test Artist');
  await page.locator('textarea').first().fill('Line one of lyrics\nLine two of lyrics');
  await page.getByRole('button', { name: 'Save song' }).click();

  await expect(page.getByText('Test Worship Song')).toBeVisible();
  await expect(page.getByText('Test Artist')).toBeVisible();
});

test('Songs page: add a chorus section to a new song', async ({ page }) => {
  await setupLocalMode(page);
  await page.goto(`${BASE}/songs`);

  await page.getByRole('button', { name: '+ New song' }).click();
  await page.getByPlaceholder('Amazing Grace').fill('Multi-Section Song');
  await page.getByRole('button', { name: '+ Chorus' }).click();

  const textareas = page.locator('textarea');
  await textareas.nth(0).fill('Verse lyrics here');
  await textareas.nth(1).fill('Chorus lyrics here');

  await page.getByRole('button', { name: 'Save song' }).click();
  const card = page.locator('div.bg-\\[\\#1a2a3a\\]').filter({ hasText: 'Multi-Section Song' });
  await expect(card).toBeVisible();
  await expect(card.getByText(/2 sections/)).toBeVisible();
});

test('Songs page: delete a song', async ({ page }) => {
  await setupLocalMode(page);

  // Pre-seed a deletable song
  await page.evaluate(() => {
    const songs = JSON.parse(localStorage.getItem('bible_app_songs') || '[]');
    songs.push({ id: 'delete-me', title: 'Song To Delete', artist: '', sections: [{ id: 's1', label: 'Verse 1', lyrics: 'Bye bye' }] });
    localStorage.setItem('bible_app_songs', JSON.stringify(songs));
  });

  await page.goto(`${BASE}/songs`);
  await expect(page.getByText('Song To Delete')).toBeVisible();

  page.once('dialog', d => d.accept());
  await page.getByText('Song To Delete').locator('..').locator('..').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Song To Delete')).not.toBeVisible();
});

// ── Schedule Panel ────────────────────────────────────────────────────────────

test('Schedule tab is visible in operator page', async ({ page }) => {
  await setupLocalMode(page);
  await expect(page.getByRole('button', { name: 'Schedule' })).toBeVisible();
});

test('Schedule tab: empty state shown initially', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.getByText('No items yet')).toBeVisible();
  await expect(page.getByText('+ Add item')).toBeVisible();
});

test('Schedule: add a song to the schedule', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('+ Add item').click();

  // Song tab should be default
  await expect(page.getByPlaceholder('Search songs…')).toBeVisible();

  // Amazing Grace should appear in list
  await expect(page.getByText('Amazing Grace').first()).toBeVisible();

  // Click it to add
  await page.getByText('Amazing Grace').first().click();

  // Should now appear in the schedule list
  await expect(page.locator('.space-y-1').getByText('Amazing Grace')).toBeVisible();
});

test('Schedule: add a scripture to the schedule', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('+ Add item').click();

  // Switch to Scripture tab
  await page.getByRole('button', { name: 'Scripture' }).click();
  await page.getByPlaceholder('e.g. John 3:16 or Romans 8:1-4').fill('John 3:16');
  await page.getByRole('button', { name: 'Add to schedule' }).click();

  await expect(page.getByText('John 3:16')).toBeVisible();
});

test('Schedule: add an announcement slide', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('+ Add item').click();

  await page.getByRole('button', { name: 'Slide' }).click();
  await page.getByPlaceholder('Title — e.g. Welcome').fill('Welcome to Church');
  await page.getByPlaceholder('Body text (optional)').fill('Service begins at 10am');
  await page.getByRole('button', { name: 'Add to schedule' }).click();

  await expect(page.getByText('Welcome to Church')).toBeVisible();
});

test('Schedule: reorder items with up/down buttons', async ({ page }) => {
  await setupLocalMode(page);

  // Pre-seed schedule with two items
  await page.evaluate(() => {
    localStorage.setItem('bible_app_schedule', JSON.stringify([
      { id: 'a', type: 'announcement', title: 'First Item', body: '' },
      { id: 'b', type: 'announcement', title: 'Second Item', body: '' },
    ]));
  });

  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Schedule' }).click();

  // Move Second Item up
  const items = page.locator('.space-y-1 > div');
  await expect(items.first()).toContainText('First Item');

  // Click ↑ on the second item
  await items.nth(1).getByRole('button', { name: '↑' }).click();
  await expect(items.first()).toContainText('Second Item');
});

test('Schedule: remove an item', async ({ page }) => {
  await setupLocalMode(page);
  await page.evaluate(() => {
    localStorage.setItem('bible_app_schedule', JSON.stringify([
      { id: 'x', type: 'announcement', title: 'Remove Me', body: '' },
    ]));
  });

  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.getByText('Remove Me')).toBeVisible();

  await page.getByRole('button', { name: '✕' }).first().click();
  await expect(page.getByText('Remove Me')).not.toBeVisible();
  await expect(page.getByText('No items yet')).toBeVisible();
});

test('Schedule: clicking a song shows section buttons', async ({ page }) => {
  await setupLocalMode(page);
  await page.evaluate(() => {
    localStorage.setItem('bible_app_schedule', JSON.stringify([
      {
        id: 's1', type: 'song', songId: 'amazing-grace',
        songTitle: 'Amazing Grace', songArtist: 'John Newton',
        sections: [
          { id: 'v1', label: 'Verse 1', lyrics: 'Amazing grace how sweet the sound' },
          { id: 'c',  label: 'Chorus',  lyrics: 'Praise the Lord' },
        ],
      },
    ]));
  });

  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Schedule' }).click();

  // Click the song item
  await page.getByText('Amazing Grace').click();

  // Section buttons should appear
  await expect(page.getByRole('button', { name: /Verse 1/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Chorus/ })).toBeVisible();
});

test('Schedule: invalid scripture reference shows error', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('+ Add item').click();
  await page.getByRole('button', { name: 'Scripture' }).click();
  await page.getByPlaceholder('e.g. John 3:16 or Romans 8:1-4').fill('not a reference');
  await page.getByRole('button', { name: 'Add to schedule' }).click();

  await expect(page.getByText('Try "John 3:16"')).toBeVisible();
});

test('Schedule persists across page reloads', async ({ page }) => {
  await setupLocalMode(page);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('+ Add item').click();
  await page.getByRole('button', { name: 'Slide' }).click();
  await page.getByPlaceholder('Title — e.g. Welcome').fill('Persistent Slide');
  await page.getByRole('button', { name: 'Add to schedule' }).click();
  await expect(page.getByText('Persistent Slide')).toBeVisible();

  // Reload and check it's still there
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.getByText('Persistent Slide')).toBeVisible();
});
