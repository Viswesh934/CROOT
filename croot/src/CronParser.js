// src/CronParser.js

export function parseCron(expr) {
  const parts = expr.trim().split(/\s+/);
  
  if (parts.length < 5 || parts.length > 6) {
    throw new Error(`Invalid cron expression: expected 5 or 6 fields, got ${parts.length}`);
  }
  
  if (parts.length === 5) parts.unshift('*'); // add seconds field if missing
  const [sec, min, hour, day, month, dow] = parts;
  
  return { 
    sec, 
    min, 
    hour, 
    day, 
    month, 
    dow,
    original: expr
  };
}

export function validateCronExpression(expr) {
  try {
    const parsed = parseCron(expr);
    const fields = [
      { name: 'seconds', value: parsed.sec, min: 0, max: 59 },
      { name: 'minutes', value: parsed.min, min: 0, max: 59 },
      { name: 'hours', value: parsed.hour, min: 0, max: 23 },
      { name: 'day of month', value: parsed.day, min: 1, max: 31 },
      { name: 'month', value: parsed.month, min: 1, max: 12 },
      { name: 'day of week', value: parsed.dow, min: 0, max: 7 }
    ];
    
    for (const field of fields) {
      validateField(field.name, field.value, field.min, field.max);
    }
    
    return { valid: true, parsed };
  } catch (error) {
    return { valid: false, error: error.message };
  }
}

function validateField(name, value, min, max) {
  if (value === '*' || value === '?') return;
  
  const parts = value.split(',');
  for (const part of parts) {
    if (part.includes('-')) {
      const rangeParts = part.split('-');
      if (rangeParts.length !== 2) throw new Error(`Invalid range in ${name}: ${part}`);
      
      const [start, end] = rangeParts.map(Number);
      if (isNaN(start) || isNaN(end) || start < min || end > max || start > end) {
        throw new Error(`Invalid range in ${name}: ${part}`);
      }
    } else if (part.includes('/')) {
      const stepParts = part.split('/');
      if (stepParts.length !== 2) throw new Error(`Invalid step in ${name}: ${part}`);
      
      const step = Number(stepParts[1]);
      if (isNaN(step) || step <= 0) {
        throw new Error(`Invalid step value in ${name}: ${part}`);
      }
      
      // Validate the range part
      if (stepParts[0] !== '*' && !stepParts[0].includes('-')) {
        const num = Number(stepParts[0]);
        if (isNaN(num) || num < min || num > max) {
          throw new Error(`Invalid value in ${name}: ${part}`);
        }
      }
    } else {
      const num = Number(part);
      if (isNaN(num) || num < min || num > max) {
        throw new Error(`Invalid value in ${name}: ${part}`);
      }
    }
  }
}

export function expandCronField(field, min, max) {
  if (field === '*' || field === '?') {
    return Array.from({ length: max - min + 1 }, (_, i) => i + min);
  }
  
  const results = new Set();
  const parts = field.split(',');
  
  for (const part of parts) {
    if (part.includes('-')) {
      if (part.includes('/')) {
        // Handle range with step: 1-10/2
        const [rangePart, stepStr] = part.split('/');
        const [start, end] = rangePart.split('-').map(Number);
        const step = Number(stepStr);
        
        for (let i = start; i <= end; i += step) {
          if (i >= min && i <= max) results.add(i);
        }
      } else {
        // Handle simple range: 1-5
        const [start, end] = part.split('-').map(Number);
        for (let i = start; i <= end; i++) {
          if (i >= min && i <= max) results.add(i);
        }
      }
    } else if (part.includes('/')) {
      // Handle step with wildcard: */5
      const [range, stepStr] = part.split('/');
      const step = Number(stepStr);
      
      let start = min;
      let end = max;
      
      if (range !== '*') {
        start = Number(range);
        end = max;
      }
      
      for (let i = start; i <= end; i += step) {
        if (i >= min && i <= max) results.add(i);
      }
    } else {
      // Handle single number
      const num = Number(part);
      if (num >= min && num <= max) results.add(num);
    }
  }
  
  return Array.from(results).sort((a, b) => a - b);
}

// Helper function to check if a field is restricted (not a wildcard)
function isRestricted(field) {
  return field !== '*' && field !== '?';
}

export function isScheduledTime(schedule, date = new Date()) {
  const checkDate = new Date(date);
  checkDate.setMilliseconds(0);
  
  try {
    const validSeconds = expandCronField(schedule.sec, 0, 59);
    const validMinutes = expandCronField(schedule.min, 0, 59);
    const validHours = expandCronField(schedule.hour, 0, 23);
    const validDays = expandCronField(schedule.day, 1, 31);
    const validMonths = expandCronField(schedule.month, 1, 12);
    const validDows = expandCronField(schedule.dow, 0, 7);
    
    // Use UTC methods for consistency with tests
    const second = checkDate.getUTCSeconds();
    const minute = checkDate.getUTCMinutes();
    const hour = checkDate.getUTCHours();
    const day = checkDate.getUTCDate();
    const month = checkDate.getUTCMonth() + 1; // JS months are 0-11
    const dow = checkDate.getUTCDay();
    
    // Check if all time fields match
    const secondsMatch = validSeconds.includes(second);
    const minutesMatch = validMinutes.includes(minute);
    const hoursMatch = validHours.includes(hour);
    const monthsMatch = validMonths.includes(month);
    
    // CRITICAL: Handle day-of-week (Sunday can be 0 or 7)
    const dowsMatch = validDows.includes(dow) || (dow === 0 && validDows.includes(7));
    const daysMatch = validDays.includes(day);
    
    // Standard cron behavior: if both day-of-month and day-of-week are restricted,
    // use OR logic (match if either matches). Otherwise use AND logic.
    const dayRestricted = isRestricted(schedule.day);
    const dowRestricted = isRestricted(schedule.dow);
    
    let dayConditionMet;
    if (dayRestricted && dowRestricted) {
      // Both restricted: use OR logic
      dayConditionMet = daysMatch || dowsMatch;
    } else {
      // At least one is wildcard: use AND logic
      dayConditionMet = daysMatch && dowsMatch;
    }
    
    return secondsMatch && minutesMatch && hoursMatch && monthsMatch && dayConditionMet;
  } catch (error) {
    // If there's any error in validation, return false
    return false;
  }
}

// Optimized next run time calculation
export function getNextRunTime(schedule, fromDate = new Date()) {
  let date = new Date(fromDate);
  date.setUTCMilliseconds(0);
  
  // Start from the next second
  date = new Date(date.getTime() + 1000);
  
  // Get valid values for each field
  const validSeconds = expandCronField(schedule.sec, 0, 59);
  const validMinutes = expandCronField(schedule.min, 0, 59);
  const validHours = expandCronField(schedule.hour, 0, 23);
  const validDays = expandCronField(schedule.day, 1, 31);
  const validMonths = expandCronField(schedule.month, 1, 12);
  const validDows = expandCronField(schedule.dow, 0, 7);
  
  const dayRestricted = isRestricted(schedule.day);
  const dowRestricted = isRestricted(schedule.dow);
  
  // Limit search to 4 years to prevent infinite loops
  const maxYears = 4;
  const startYear = date.getUTCFullYear();
  
  for (let yearOffset = 0; yearOffset < maxYears; yearOffset++) {
    const currentYear = startYear + yearOffset;
    
    for (const month of validMonths) {
      // Skip months we've already passed in the start year
      if (yearOffset === 0 && month < date.getUTCMonth() + 1) continue;
      
      const daysInMonth = new Date(Date.UTC(currentYear, month, 0)).getUTCDate();
      const validDaysInMonth = validDays.filter(d => d <= daysInMonth);
      
      for (const day of validDaysInMonth) {
        // Skip days we've already passed in the start month
        if (yearOffset === 0 && month === date.getUTCMonth() + 1 && day < date.getUTCDate()) continue;
        
        const testDate = new Date(Date.UTC(currentYear, month - 1, day));
        const dow = testDate.getUTCDay();
        
        // Check day constraint (OR logic if both restricted)
        const dowMatch = validDows.includes(dow) || (dow === 0 && validDows.includes(7));
        const dayMatch = validDaysInMonth.includes(day);
        
        let dayConditionMet;
        if (dayRestricted && dowRestricted) {
          dayConditionMet = dayMatch || dowMatch;
        } else {
          dayConditionMet = dayMatch && dowMatch;
        }
        
        if (!dayConditionMet) continue;
        
        for (const hour of validHours) {
          // Skip hours we've already passed on the start day
          if (yearOffset === 0 && month === date.getUTCMonth() + 1 && 
              day === date.getUTCDate() && hour < date.getUTCHours()) continue;
          
          for (const minute of validMinutes) {
            // Skip minutes we've already passed in the start hour
            if (yearOffset === 0 && month === date.getUTCMonth() + 1 && 
                day === date.getUTCDate() && hour === date.getUTCHours() && 
                minute < date.getUTCMinutes()) continue;
            
            for (const second of validSeconds) {
              // Skip seconds we've already passed in the start minute
              if (yearOffset === 0 && month === date.getUTCMonth() + 1 && 
                  day === date.getUTCDate() && hour === date.getUTCHours() && 
                  minute === date.getUTCMinutes() && second <= date.getUTCSeconds()) continue;
              
              return new Date(Date.UTC(currentYear, month - 1, day, hour, minute, second));
            }
          }
        }
      }
    }
  }
  
  throw new Error('Could not find next execution time within 4 years');
}

export function getPreviousRunTime(schedule, fromDate = new Date()) {
  let date = new Date(fromDate);
  date.setMilliseconds(0);
  
  // Go back one second to start
  date = new Date(date.getTime() - 1000);
  
  const maxIterations = 366 * 24 * 60 * 60; // One year worth of seconds
  
  for (let i = 0; i < maxIterations; i++) {
    if (isScheduledTime(schedule, date)) {
      return date;
    }
    date = new Date(date.getTime() - 1000);
  }
  
  throw new Error('Could not find previous execution time within one year');
}

export function getRunTimesBetween(schedule, startDate, endDate, limit = 100) {
  const runs = [];
  let current = new Date(startDate);
  
  for (let i = 0; i < limit; i++) {
    try {
      current = getNextRunTime(schedule, current);
      
      if (current.getTime() > endDate.getTime()) {
        break;
      }
      
      runs.push(new Date(current));
      
      // Move to the exact time we just found (no +1000, getNextRunTime handles that)
    } catch (error) {
      // If we can't find next run time, break
      break;
    }
  }
  
  return runs;
}

export function explainCronExpression(expr) {
  const parsed = parseCron(expr);
  const explanation = {
    original: expr,
    description: '',
    fields: {}
  };
  
  explanation.fields.seconds = explainField(parsed.sec, 'second', 0, 59);
  explanation.fields.minutes = explainField(parsed.min, 'minute', 0, 59);
  explanation.fields.hours = explainField(parsed.hour, 'hour', 0, 23);
  explanation.fields.dayOfMonth = explainField(parsed.day, 'day of month', 1, 31);
  explanation.fields.month = explainField(parsed.month, 'month', 1, 12);
  explanation.fields.dayOfWeek = explainField(parsed.dow, 'day of week', 0, 7);
  
  // Generate human-readable description
  const parts = [
    `At ${explanation.fields.seconds.text} of`,
    explanation.fields.minutes.text,
    explanation.fields.hours.text,
    explanation.fields.dayOfMonth.text,
    explanation.fields.month.text,
    explanation.fields.dayOfWeek.text
  ];
  
  explanation.description = parts.join(' ');
  
  return explanation;
}

function explainField(field, name, min, max) {
  if (field === '*') {
    return { type: 'every', text: `every ${name}` };
  }
  
  if (field === '?') {
    return { type: 'any', text: `any ${name}` };
  }
  
  if (field.includes(',')) {
    const values = field.split(',').map(v => v.trim());
    return { type: 'specific', text: `${name}s ${values.join(', ')}` };
  }
  
  if (field.includes('-') && field.includes('/')) {
    const [range, step] = field.split('/');
    const [start, end] = range.split('-');
    return { type: 'step', text: `every ${step} ${name}s from ${start} to ${end}` };
  }
  
  if (field.includes('-')) {
    const [start, end] = field.split('-');
    return { type: 'range', text: `from ${start} to ${end} ${name}` };
  }
  
  if (field.includes('/')) {
    const [range, step] = field.split('/');
    const rangeText = range === '*' ? '' : ` from ${range}`;
    return { type: 'step', text: `every ${step} ${name}s${rangeText}` };
  }
  
  return { type: 'specific', text: `at ${name} ${field}` };
}