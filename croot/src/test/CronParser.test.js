// test/CronParser.test.js
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import {
  parseCron,
  validateCronExpression,
  expandCronField,
  getNextRunTime,
  getPreviousRunTime,
  getRunTimesBetween,
  explainCronExpression,
  isScheduledTime
} from '../CronParser.js';

describe('CronParser', () => {
  describe('parseCron', () => {
    it('should parse 5-field expression and add seconds', () => {
      const result = parseCron('* * * * *');
      expect(result).to.deep.equal({
        sec: '*',
        min: '*',
        hour: '*',
        day: '*',
        month: '*',
        dow: '*',
        original: '* * * * *'
      });
    });

    it('should parse 6-field expression', () => {
      const result = parseCron('0 */5 * * * *');
      expect(result.sec).to.equal('0');
      expect(result.min).to.equal('*/5');
    });

    it('should handle expressions with multiple spaces', () => {
      const result = parseCron('  *   *   *   *   *  ');
      expect(result).to.deep.equal({
        sec: '*',
        min: '*',
        hour: '*',
        day: '*',
        month: '*',
        dow: '*',
        original: '  *   *   *   *   *  '
      });
    });
  });

  describe('validateCronExpression', () => {
    it('should validate correct expressions', () => {
      const validExpressions = [
        '* * * * *',
        '0 * * * *',
        '0 0 * * *',
        '0 0 1 * *',
        '0 0 1 1 *',
        '*/5 * * * *',
        '0 9-17 * * *',
        '0 0 1,15 * *',
        '0 0 * * 1-5'
      ];

      validExpressions.forEach(expr => {
        const result = validateCronExpression(expr);
        expect(result.valid, `Expression "${expr}" should be valid`).to.be.true;
      });
    });

    it('should reject invalid expressions', () => {
      const invalidExpressions = [
        '',
        '* * * *',
        '* * * * * * *',
        '60 * * * *',
        '* 24 * * *',
        '* * 32 * *',
        '* * * 13 *',
        '* * * * 8',
        '1-60 * * * *',
        'a * * * *'
      ];

      invalidExpressions.forEach(expr => {
        const result = validateCronExpression(expr);
        expect(result.valid, `Expression "${expr}" should be invalid`).to.be.false;
        expect(result.error).to.be.a('string');
      });
    });
  });

  describe('expandCronField', () => {
    it('should expand wildcard', () => {
      const result = expandCronField('*', 0, 59);
      expect(result).to.have.length(60);
      expect(result[0]).to.equal(0);
      expect(result[59]).to.equal(59);
    });

    it('should expand specific values', () => {
      const result = expandCronField('5', 0, 59);
      expect(result).to.deep.equal([5]);
    });

    it('should expand lists', () => {
      const result = expandCronField('1,3,5', 0, 59);
      expect(result).to.deep.equal([1, 3, 5]);
    });

    it('should expand ranges', () => {
      const result = expandCronField('1-5', 0, 59);
      expect(result).to.deep.equal([1, 2, 3, 4, 5]);
    });

    it('should expand steps with wildcard', () => {
      const result = expandCronField('*/5', 0, 59);
      expect(result).to.deep.equal([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    });

    it('should expand steps with range', () => {
      const result = expandCronField('1-10/2', 0, 59);
      expect(result).to.deep.equal([1, 3, 5, 7, 9]);
    });
  });

  describe('getNextRunTime', () => {
  it('should calculate next run for specific time', () => {
    const schedule = parseCron('0 30 14 * * *'); // 2:30 PM daily
    const fromDate = new Date('2024-01-01T12:00:00.000Z'); // Noon UTC
    const next = getNextRunTime(schedule, fromDate);
    
    // Should find 2:30 PM on the same day
    expect(next).to.be.instanceOf(Date);
    expect(next.getUTCDate()).to.equal(1); // Same day (Jan 1st)
    expect(next.getUTCHours()).to.equal(14); // 2 PM UTC
    expect(next.getUTCMinutes()).to.equal(30); // 30 minutes
    expect(next.getUTCSeconds()).to.equal(0); // 0 seconds
  });

  it('should handle month constraints', function() {
    this.timeout(5000);
    
    // 1st of January at midnight
    const schedule = parseCron('0 0 0 1 1 *');
    const fromDate = new Date('2024-06-01T00:00:00.000Z'); // June 1st
    const next = getNextRunTime(schedule, fromDate);
    
    // Should find Jan 1st of next year
    expect(next).to.be.instanceOf(Date);
    expect(next.getUTCFullYear()).to.equal(2025); // Next year
    expect(next.getUTCMonth()).to.equal(0); // January (0-based)
    expect(next.getUTCDate()).to.equal(1); // 1st
  });
});

describe('getRunTimesBetween', () => {
  it('should get multiple run times', () => {
    const schedule = parseCron('*/5 * * * * *'); // Every 5 seconds
    const start = new Date('2024-01-01T00:00:00.000Z');
    const end = new Date('2024-01-01T00:00:20.000Z'); // 20 second window
    
    const runs = getRunTimesBetween(schedule, start, end, 10);
    
    // Should get runs within the 20-second window
    // Every 5 seconds: 5, 10, 15 (3 runs, not 4 because we start checking from next second)
    expect(runs.length).to.be.within(3, 4);
    
    runs.forEach(run => {
      expect(run).to.be.instanceOf(Date);
      expect(run.getTime()).to.be.greaterThanOrEqual(start.getTime());
      expect(run.getTime()).to.be.lessThanOrEqual(end.getTime());
    });
  });
});
  describe('explainCronExpression', () => {
    it('should explain simple expression', () => {
      const explanation = explainCronExpression('0 * * * *');
      
      expect(explanation).to.have.property('original');
      expect(explanation).to.have.property('description');
      expect(explanation).to.have.property('fields');
      expect(explanation.description).to.be.a('string');
    });

    it('should explain complex expression', () => {
      const explanation = explainCronExpression('0 9-17/2 * * 1-5');
      
      expect(explanation.fields.hours.type).to.equal('step');
      expect(explanation.fields.dayOfWeek.type).to.equal('range');
    });
  });

  describe('isScheduledTime', () => {
    it('should return true for matching time', () => {
      const schedule = parseCron('0 30 14 * * *'); // 2:30 PM daily
      const testDate = new Date('2024-01-01T14:30:00Z');
      
      const result = isScheduledTime(schedule, testDate);
      
      expect(result).to.be.true;
    });

    it('should return false for non-matching time', () => {
      const schedule = parseCron('0 30 14 * * *'); // 2:30 PM daily
      const testDate = new Date('2024-01-01T14:31:00Z');
      
      const result = isScheduledTime(schedule, testDate);
      
      expect(result).to.be.false;
    });
  });
});