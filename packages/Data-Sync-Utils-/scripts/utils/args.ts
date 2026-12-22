export function parseArgs(): Record<string, string> {
  const args = process.argv.slice(2);
  const parsedArgs: Record<string, string> = {};
  
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = args[i + 1];
      if (value && !value.startsWith('--')) {
        parsedArgs[key] = value;
        i++;
      } else {
        parsedArgs[key] = 'true';
      }
    }
  }
  
  return parsedArgs;
} 