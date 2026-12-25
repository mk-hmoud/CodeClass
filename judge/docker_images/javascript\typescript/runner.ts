import * as fs from 'fs';
import * as path from 'path';
import { execFile, spawn } from 'child_process';
import { tmpdir } from 'os';
import { mkdtempSync, writeFileSync, chmodSync } from 'fs';

interface TestCase {
  testCaseId: string;
  input: string;
  expectedOutput: string;
  isPublic?: boolean;
}

interface TestResult {
  testCaseId: string;
  input: string[];
  expectedOutput: string;
  actual: string | null;
  status: string | null;
  error: string | null;
  errorType?: string;
  fullError?: string;
  executionTime: number | null;
  isPublic?: boolean;
}

interface InputData {
  code: string;
  testCases: TestCase[];
  language: string;
  libraryCode?: string;
}

interface Verdict {
  status: string;
  testResults?: TestResult[];
  metrics?: {
    passedTests: number;
    totalTests: number;
    averageRuntime: number;
  };
  error?: {
    errorType: string;
    errorMessage: string;
    fullError?: string;
  };
}

// What one test may take. Output beyond the limit would exhaust the sandbox's
// memory and lose the whole verdict.
const TEST_TIMEOUT_MS = 5000;
const COMPILE_TIMEOUT_MS = 30000;
const MAX_TEST_OUTPUT = 8 * 1024 * 1024;

// Student code is compiled and run as another user than this runner, so that it
// cannot reach the runner's output or memory through /proc and print its own
// verdict. See sandbox.py in the Python runners, which do the same. Without
// root (trying the runner by hand) everything runs as the current user.
const STUDENT_UID = 1000;
const separate = process.geteuid!() === 0;
const studentIds = separate ? { uid: STUDENT_UID, gid: STUDENT_UID } : {};
const studentEnv = { ...process.env, HOME: '/tmp' };

/** File access as the student. Only use while no student process is alive. */
function asStudent<T>(work: () => T): T {
  if (!separate) return work();
  process.setegid!(STUDENT_UID);
  process.seteuid!(STUDENT_UID);
  try {
    return work();
  } finally {
    process.seteuid!(0);
    process.setegid!(0);
  }
}

/** Children inherit this: when memory runs out, they go before the runner. */
function setOomScore(value: number) {
  try {
    writeFileSync('/proc/self/oom_score_adj', String(value));
  } catch (e) {
    // not essential
  }
}

/** Ends every process the student left behind. Only as PID 1 of a container:
 *  elsewhere -1 means the whole session. */
function killLeftovers() {
  if (process.pid !== 1) return;
  try {
    process.kill(-1, 'SIGKILL');
  } catch (e) {
    // none left
  }
}

async function main() {
  try {
    let inputData = '';
    process.stdin.on('data', (chunk) => {
      inputData += chunk;
    });

    await new Promise<void>((resolve) => {
      process.stdin.on('end', resolve);
    });

    let data: InputData;
    try {
      data = JSON.parse(inputData);
    } catch (e) {
      console.log(JSON.stringify({
        status: "error",
        errorMessage: "Invalid JSON input"
      }));
      return;
    }

    const code = data.code || '';
    const testCases = data.testCases || [];
    const lang = (data.language || 'typescript').toLowerCase();

    const results: TestResult[] = [];
    
    const tmpDir = asStudent(() => {
      const dir = mkdtempSync(path.join(tmpdir(), 'ts-runner-'));
      chmodSync(dir, 0o755);
      return dir;
    });
    process.chdir(tmpDir);
    
    const ext = lang === 'javascript' ? 'js' : 'ts';
    const sourcePath = path.join(tmpDir, `main.${ext}`);
    const compiledPath = path.join(tmpDir, 'main.js');
    
    asStudent(() => writeFileSync(sourcePath, code));

    const libraryCode = data.libraryCode;
    let libPath: string | null = null;
    if (libraryCode) {
      libPath = path.join(tmpDir, `lib.${ext}`);
      const target = libPath;
      asStudent(() => writeFileSync(target, libraryCode));
    }

    if (lang === 'typescript') {
      // Create a basic tsconfig.json
      const tsConfig = {
        compilerOptions: {
          target: "ES2020",
          module: "CommonJS",
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          forceConsistentCasingInFileNames: true,
          outDir: tmpDir
        },
        files: libPath ? [sourcePath, libPath] : [sourcePath]
      };
      
      asStudent(() => writeFileSync(path.join(tmpDir, 'tsconfig.json'), JSON.stringify(tsConfig)));
      
      const compilePromise = new Promise<{success: boolean, stdout: string, stderr: string}>((resolve) => {
        execFile('tsc', ['--project', tmpDir], {
          ...studentIds, env: studentEnv, timeout: COMPILE_TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: MAX_TEST_OUTPUT,
        }, (error, stdout, stderr) => {
          resolve({
            success: !error,
            stdout,
            stderr
          });
        });
      });
      
      const compileResult = await compilePromise;
      
      if (!compileResult.success) {
        const errorMsg = compileResult.stderr || compileResult.stdout;
        
        // extract meaningful errors
        const errorLines = errorMsg.split('\n');
        const filteredErrors = errorLines.filter(line => 
          /error TS\d+:|warning TS\d+:/.test(line)
        );
        
        // if no specific errors found, use all output
        const finalErrors = filteredErrors.length > 0 ? filteredErrors : errorLines;
        
        const verdict: Verdict = {
          status: "compile_error",
          error: {
            errorType: "COMPILATION_FAILED",
            errorMessage: finalErrors.join('\n'),
            fullError: errorMsg
          }
        };
        
        console.log(JSON.stringify(verdict));
        return;
      }
    } else {
      // if JavaScript, just copy the file to the "compiled" path
      asStudent(() => fs.copyFileSync(sourcePath, compiledPath));
    }
    
    for (const tc of testCases) {
      const testCaseId = tc.testCaseId;
      const rawInput = tc.input || '';
      const expectedOutput = (tc.expectedOutput || '').trim();
      const isPublic = tc.isPublic;
      
      let args: string[] = [];
      if (rawInput) {
        if (rawInput.includes(',')) {
          args = rawInput.split(',').map(part => part.trim()).filter(Boolean);
        } else {
          // split on any whitespace (spaces, tabs, newlines)
          args = rawInput.split(/\s+/).filter(Boolean);
        }
      }
      
      const result: TestResult = {
        testCaseId,
        input: args,
        expectedOutput,
        actual: null,
        status: null,
        error: null,
        executionTime: null,
        isPublic
      };
      
      try {
        const start = Date.now();
        
        setOomScore(1000);
        const nodeProcess = spawn('node', [compiledPath, ...args], {
          ...studentIds,
          env: studentEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: true, // its own process group, so its children die with it
        });
        setOomScore(0);

        // SIGKILL: a program can ignore SIGTERM and outlive the limit.
        let stopped: string | null = null;
        const stop = (reason: string) => {
          stopped = stopped || reason;
          try {
            process.kill(-nodeProcess.pid!, 'SIGKILL');
          } catch (e) {
            // already gone
          }
          killLeftovers(); // ones that moved to another group
        };
        const timer = setTimeout(
          () => stop(`Time limit exceeded (${TEST_TIMEOUT_MS / 1000}s)`), TEST_TIMEOUT_MS);
        
        let stdout = '';
        let stderr = '';
        
        nodeProcess.stdout.on('data', (data) => {
          stdout += data.toString();
          if (stdout.length > MAX_TEST_OUTPUT) stop('Too much output');
        });
        
        nodeProcess.stderr.on('data', (data) => {
          stderr += data.toString();
          if (stderr.length > MAX_TEST_OUTPUT) stop('Too much output');
        });
        
        const exitCode = await new Promise<number | null>((resolve) => {
          nodeProcess.on('close', resolve);
          nodeProcess.on('error', () => resolve(null));
        });
        clearTimeout(timer);
        killLeftovers();
        
        const elapsed = Date.now() - start;
        
        const actual = stopped ? stdout.slice(0, 10000).trim() : stdout.trim();
        const errout = stopped ? stopped : stderr.trim();
        
        result.actual = actual;
        result.executionTime = elapsed;
        
        if (stopped || exitCode !== 0) {
          result.status = "runtime_error";
          
          if (stopped) {
            result.errorType = stopped.startsWith('Time') ? "TIMEOUT" : "OUTPUT_LIMIT";
            result.error = stopped;
          } else if (errout.includes('RangeError')) {
            result.errorType = "RANGE_ERROR";
            result.error = "Range error - e.g., invalid array length or numeric overflow";
          } else if (errout.includes('TypeError')) {
            result.errorType = "TYPE_ERROR";
            result.error = "Type error - operation on wrong type of value";
          } else if (errout.includes('ReferenceError')) {
            result.errorType = "REFERENCE_ERROR";
            result.error = "Reference error - reference to undefined variable";
          } else if (errout.includes('SyntaxError')) {
            result.errorType = "SYNTAX_ERROR";
            result.error = "Syntax error in code";
          } else {
            result.errorType = "RUNTIME_ERROR";
            result.error = errout || `Program exited with code ${exitCode}`;
          }
          
          result.fullError = errout;
        } else {
          if (actual === expectedOutput) {
            result.status = "passed";
          } else {
            result.status = "failed";
            result.error = `Expected: '${expectedOutput}', Got: '${actual}'`;
          }
        }
      } catch (e) {
        const error = e as Error;
        if (error.message.includes('timeout')) {
          result.status = "timeout";
          result.errorType = "EXECUTION_TIMEOUT";
          result.error = "Execution timed out after 5 seconds";
          result.executionTime = 5000;
        } else {
          result.status = "error";
          result.errorType = "EXECUTION_EXCEPTION";
          result.error = error.message;
        }
      }
      
      results.push(result);
    }
    
    const passedTests = results.filter(r => r.status === "passed").length;
    const totalTests = results.length;
    const totalRuntime = results.reduce((sum, r) => sum + (r.executionTime || 0), 0);
    const averageRuntime = totalTests > 0 ? Math.floor(totalRuntime / totalTests) : 0;

    const verdict: Verdict = {
      status: "completed",
      testResults: results,
      metrics: {
        passedTests,
        totalTests,
        averageRuntime
      }
    };

    console.log(JSON.stringify(verdict));
    
  } catch (e) {
    const error = e as Error;
    const verdict: Verdict = {
      status: "error",
      error: {
        errorType: "SYSTEM_ERROR",
        errorMessage: error.message,
        fullError: error.stack
      }
    };
    console.log(JSON.stringify(verdict));
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});