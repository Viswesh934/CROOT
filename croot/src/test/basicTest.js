// tests/test-basic.js
import { CronJob } from '../CronJob.js';

const job = new CronJob('*/3 * * * * *', async () => {
  console.log('Tick at', new Date().toISOString());
  if (Math.random() < 0.4) throw new Error('Random failure!');
}, {
  retries: 2,
  retryDelay: 1000,
  immediate: true,
});

job.on('start', () => console.log('✅ Job started'));
job.on('tick', () => console.log('✅ Job executed'));
job.on('retry', (n) => console.log(`🔁 Retrying #${n}`));
job.on('error', (err) => console.log('⚠️ Error:', err.message));
job.on('failed', (err) => console.log('❌ Failed permanently:', err.message));

job.start();
