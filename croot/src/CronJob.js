import { EventEmitter } from 'events';
import { 
  parseCron, 
  getNextRunTime, 
  getPreviousRunTime,
  getRunTimesBetween,
  explainCronExpression,
  isScheduledTime,
  validateCronExpression
} from './CronParser.js';

export class CronJob extends EventEmitter {
  constructor(expr, handler, options = {}) {
    super();
    if (typeof handler !== 'function') {
      throw new Error('CronJob requires a valid handler function');
    }

    // Validate the expression
    const validation = validateCronExpression(expr);
    if (!validation.valid) {
      throw new Error(`Invalid cron expression: ${validation.error}`);
    }

    // Config
    this.expr = expr;
    this.handler = handler;
    this.schedule = parseCron(expr);
    this.retries = options.retries ?? 0;
    this.retryDelay = options.retryDelay ?? 2000;
    this.immediate = options.immediate ?? false;
    this.timezone = options.timezone ?? 'UTC';
    this.maxIterations = options.maxIterations ?? 100000;

    // Internal state
    this.running = false;
    this.timeout = null;
    this.retryCount = 0;
    this.executing = false;
    this.lastRun = null;
    this.nextRun = null;
  }

  /** Start the cron job */
  start() {
    if (this.running) return;
    this.running = true;
    
    // Emit start event immediately
    this.emit('start', this.expr);
    
    // Calculate next run time
    this.nextRun = getNextRunTime(this.schedule, new Date());
    this.emit('scheduled', this.nextRun);
    
    if (this.immediate) {
      // Run immediately but don't wait for it
      setImmediate(() => this.runOnce());
    }
    
    this.scheduleNext();
  }

  /** Schedule next run */
  scheduleNext() {
    if (!this.running) return;
    
    this.nextRun = getNextRunTime(this.schedule, new Date());
    const delay = Math.max(this.nextRun - new Date(), 0);

    this.emit('scheduled', this.nextRun);

    this.timeout = setTimeout(async () => {
      this.lastRun = new Date();
      await this.runOnce();
      this.scheduleNext();
    }, delay);
  }

  /** Get explanation of the cron expression */
  explain() {
    return explainCronExpression(this.expr);
  }

  /** Get next scheduled run time */
  getNextSchedule() {
    return this.nextRun ? new Date(this.nextRun) : getNextRunTime(this.schedule, new Date());
  }

  /** Get previous run time */
  getPreviousSchedule(fromDate = new Date()) {
    return getPreviousRunTime(this.schedule, fromDate);
  }

  /** Get upcoming run times */
  getUpcomingRunTimes(count = 5, fromDate = new Date()) {
    const endDate = new Date(fromDate);
    endDate.setDate(endDate.getDate() + 365); // Look ahead 1 year
    
    return getRunTimesBetween(this.schedule, fromDate, endDate, count);
  }

  /** Check if a specific time matches the schedule */
  isScheduledTime(date = new Date()) {
    return isScheduledTime(this.schedule, date);
  }

  /** Stop the cron job completely */
  stop() {
    if (!this.running) return;
    clearTimeout(this.timeout);
    this.running = false;
    this.emit('stop');
  }

  /** Pause (no auto-reschedule until resume) */
  pause() {
    clearTimeout(this.timeout);
    this.emit('pause');
  }

  /** Resume after pause */
  resume() {
    if (!this.running) return;
    this.emit('resume');
    this.scheduleNext();
  }
  
  /** Core execution logic */
async runOnce() {
  if (this.executing) {
    // If already executing, don't start a new one
    return;
  }
  this.executing = true;

  const executeWithRetries = async (attempt = 1) => {
    try {
      await this.handler();
      this.retryCount = 0;
      this.emit('tick', new Date());
    } catch (err) {
      if (attempt <= this.retries) {
        this.retryCount = attempt;
        this.emit('retry', this.retryCount);
        
        await new Promise(resolve => setTimeout(resolve, this.retryDelay));
        return executeWithRetries(attempt + 1);
      } else {
        throw err;
      }
    }
  };

  try {
    await executeWithRetries(1);
  } catch (err) {
    this.emit('failed', err);
    this.retryCount = 0;
    throw err;
  } finally {
    this.executing = false;
  }
}

  /** Alternative non-blocking retry approach */
  async runOnceNonBlocking() {
    if (this.executing) return;
    this.executing = true;

    const executeWithRetries = async (attempt = 1) => {
      try {
        await this.handler();
        this.retryCount = 0;
        this.emit('success', new Date());
      } catch (err) {
        if (attempt <= this.retries) {
          this.retryCount = attempt;
          this.emit('retry', attempt, this.retryDelay);
          
          setTimeout(() => {
            executeWithRetries(attempt + 1);
          }, this.retryDelay);
        } else {
          this.emit('failed', err);
          this.retryCount = 0;
          throw err;
        }
      } finally {
        if (attempt > this.retries || attempt === 1) {
          this.executing = false;
        }
      }
    };

    await executeWithRetries(1);
  }
}