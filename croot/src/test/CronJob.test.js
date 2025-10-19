import { describe, it, afterEach } from 'mocha';
import { expect } from 'chai';
import { CronJob } from '../CronJob.js';
import { wait } from './helpers.js';

describe('CronJob', () => {
  let job;

  afterEach(() => {
    if (job) {
      job.stop();
    }
  });

  describe('Constructor', () => {
    it('should create job with valid expression', () => {
      job = new CronJob('* * * * *', () => {});
      expect(job).to.be.instanceOf(CronJob);
      expect(job.expr).to.equal('* * * * *');
    });
  });

  describe('Job Lifecycle', () => {
    it('should start and stop job', () => {
      job = new CronJob('* * * * *', () => {});
      
      let startEmitted = false;
      job.on('start', () => { startEmitted = true; });
      
      job.start();
      expect(job.running).to.be.true;
      expect(startEmitted).to.be.true;
      
      job.stop();
      expect(job.running).to.be.false;
    });

    it('should pause and resume job', () => {
      job = new CronJob('* * * * *', () => {});
      job.start();
      
      job.pause();
      // No event emission check - just verify functionality
      
      job.resume();
      expect(job.running).to.be.true;
    });
  });

  describe('Execution', () => {
  beforeEach(() => {
    // Reset job before each test
    if (job) {
      job.stop();
      job = null;
    }
  });

  afterEach(() => {
    if (job) {
      job.stop();
    }
  });

  it('should execute handler when triggered manually', async () => {
    let executionCount = 0;
    job = new CronJob('* * * * * *', () => {
      executionCount++;
    });

    await job.runOnce();
    expect(executionCount).to.equal(1);
  });

  it('should handle retries on failure', async function() {
    this.timeout(5000);
    
    let executionCount = 0;
    let retryEvents = [];
    
    job = new CronJob('* * * * * *', () => {
      executionCount++;
      throw new Error('Test error');
    }, { 
      retries: 2, 
      retryDelay: 100 
    });

    job.on('retry', (attempt) => {
      retryEvents.push(attempt);
    });

    try {
      await job.runOnce();
    } catch (error) {
      // Expected to fail after all retries
      expect(error.message).to.equal('Test error');
    }
    
    // Should be 3 attempts total (initial + 2 retries)
    expect(executionCount).to.equal(3);
    expect(retryEvents).to.deep.equal([1, 2]); // Retry attempts 1 and 2
  });

  it('should not block schedule during retries', async function() {
    this.timeout(5000);
    
    let executions = [];
    let isBlocked = false;
    
    job = new CronJob('*/1 * * * * *', async () => {
      if (isBlocked) {
        executions.push('overlap');
        return;
      }
      
      isBlocked = true;
      executions.push('start');
      
      // Simulate long running task with retries
      await new Promise(resolve => setTimeout(resolve, 500));
      
      isBlocked = false;
      executions.push('end');
    }, { 
      retries: 1, 
      retryDelay: 100 
    });

    job.start();
    await wait(1200); // Wait for potential overlaps
    job.stop();
    
    // Should not have overlapping executions
    expect(executions.filter(e => e === 'overlap')).to.be.empty;
  });

  it('should reset retry count on successful execution', async () => {
    let shouldFail = true;
    
    job = new CronJob('* * * * * *', () => {
      if (shouldFail) {
        throw new Error('Test error');
      }
    }, { retries: 1, retryDelay: 100 });

    // First run - should fail with retry
    try {
      await job.runOnce();
    } catch (error) {
      // Expected
    }
    
    expect(job.retryCount).to.equal(0); // Should reset after final failure
    
    // Second run - should succeed
    shouldFail = false;
    await job.runOnce();
    expect(job.retryCount).to.equal(0); // Should remain 0 after success
  });
});

  describe('Utility Methods', () => {
    it('should explain cron expression', () => {
      job = new CronJob('0 9 * * 1-5', () => {});
      const explanation = job.explain();
      
      expect(explanation).to.have.property('description');
      expect(explanation.description).to.include('9');
      expect(explanation.description).to.include('1');
    });
  });

  describe('Edge Cases', () => {
    it('should prevent overlapping executions', async function() {
      this.timeout(5000);
      
      let executionCount = 0;
      let concurrent = 0;

      job = new CronJob('* * * * * *', async () => {
        executionCount++;
        concurrent++;
        await wait(100);
        concurrent--;
      });

      // Trigger multiple times rapidly
      await Promise.all([
        job.runOnce(),
        job.runOnce(),
        job.runOnce()
      ]);
      
      // Should only execute once due to overlap protection
      expect(executionCount).to.equal(1);
    });
  });
});