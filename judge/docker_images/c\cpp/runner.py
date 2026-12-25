import json
import sys
import os
import time
import re
import glob
import base64

from sandbox import MAX_OUTPUT_BYTES, TOO_MUCH_OUTPUT, as_student, make_workdir, run

COMPILE_TIMEOUT = 30  # seconds

def main():
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        print(json.dumps({
            "status": "error",
            "errorMessage": "Invalid JSON input"
        }))
        return

    code = data.get('code', '')
    test_cases = data.get('testCases', [])
    lang = data.get('language', 'cpp').lower()
    output_type = (data.get('outputType') or 'text').lower()

    results = []

    ext = 'c' if lang == 'c' else 'cpp'
    files = {f'main.{ext}': code}
    if data.get('libraryCode'):
        files['lib.h'] = data['libraryCode']
    tmpdir = make_workdir(files)
    source_path = os.path.join(tmpdir, f'main.{ext}')
    exe_path = os.path.join(tmpdir, 'main')

    compiler = ['gcc', '-std=c11'] if lang == 'c' else ['g++', '-std=c++17']
    compile_cmd = compiler + ['-Wall', '-Wextra', '-O2', '-o', exe_path, source_path, '-lpng']
    compile_result = run(compile_cmd, cwd=tmpdir, timeout=COMPILE_TIMEOUT)

    if compile_result.timed_out:
        message = f"Compilation took longer than {COMPILE_TIMEOUT} seconds"
        print(json.dumps({
            "status": "compile_error",
            "error": {"errorType": "COMPILATION_TIMEOUT", "errorMessage": message, "fullError": message}
        }))
        return
    
    if compile_result.returncode != 0:
        # format compiler errors
        error_msg = compile_result.stderr
        
        # try to extract meaningful errors and filter out noise
        error_lines = error_msg.split('\n')
        filtered_errors = []
        
        for line in error_lines:
            if re.search(r'(error:|warning:|note:|undefined reference)', line):
                filtered_errors.append(line)
        
        # if no specific errors found, use the last 20 lines
        if not filtered_errors:
            filtered_errors = error_lines[-20:]
            
        verdict = {
          "status": "compile_error",
          "error": {
            "errorType": "COMPILATION_FAILED",
            "errorMessage": "\n".join(filtered_errors),
            "fullError": error_msg
          }
        }
        print(json.dumps(verdict))
        return

    for tc in test_cases:
        test_case_id = tc.get('testCaseId')
        raw_input = tc.get('input', '')
        expected_output = (tc.get('expectedOutput') or '').strip()
        is_public = tc.get('isPublic')

        # parse input, this supports both comma,separated and space separated arguments
        args = []
        if raw_input:
            if ',' in raw_input:
                args = [part.strip() for part in raw_input.split(',') if part.strip()]
            else:
                args = raw_input.split()

        result = {
            "testCaseId": test_case_id,
            "input": args,
            "expectedOutput": expected_output,
            "actual": None,
            "status": None,
            "error": None,
            "executionTime": None,
            "isPublic": is_public
        }

        if output_type == 'image':
            # Clear any PNG left over from a previous test case's run so we
            # don't pick up a stale image if this run doesn't produce one.
            with as_student():
                for stale in glob.glob(os.path.join(tmpdir, '*.png')):
                    try:
                        os.remove(stale)
                    except OSError:
                        pass

        try:
            start = time.time()
            proc = run([exe_path] + args, cwd=tmpdir, timeout=5)
            elapsed = (time.time() - start) * 1000

            errout = proc.stderr.strip()
            result["executionTime"] = int(elapsed)

            if proc.timed_out:
                result["status"] = "timeout"
                result["errorType"] = "EXECUTION_TIMEOUT"
                result["error"] = "Execution timed out after 5 seconds"
                result["executionTime"] = 5000
            elif proc.too_much_output:
                result["status"] = "runtime_error"
                result["errorType"] = "OUTPUT_LIMIT"
                result["error"] = TOO_MUCH_OUTPUT
            elif proc.returncode != 0:
                result["status"] = "runtime_error"

                if "Segmentation fault" in errout:
                    result["errorType"] = "SEGMENTATION_FAULT"
                    result["error"] = "Segmentation fault - program tried to access invalid memory"
                elif "Bus error" in errout:
                    result["errorType"] = "BUS_ERROR"
                    result["error"] = "Bus error - memory access alignment issue"
                elif "Floating point exception" in errout:
                    result["errorType"] = "FLOATING_POINT_EXCEPTION"
                    result["error"] = "Floating point exception - division by zero or invalid operation"
                elif "Aborted" in errout:
                    result["errorType"] = "ABORTED"
                    result["error"] = "Program aborted - possibly due to a failed assertion"
                else:
                    result["errorType"] = "RUNTIME_ERROR"
                    result["error"] = errout if errout else f"Program exited with code {proc.returncode}"

                result["fullError"] = errout
            elif output_type == 'image':
                # Read as the student: a link to a file of the runner's must fail.
                with as_student():
                    png_files = sorted(
                        glob.glob(os.path.join(tmpdir, '*.png')),
                        key=os.path.getmtime,
                        reverse=True
                    )
                    image = b''
                    if png_files and os.path.isfile(png_files[0]):
                        with open(png_files[0], 'rb') as img_f:
                            image = img_f.read(MAX_OUTPUT_BYTES + 1)
                if len(image) > MAX_OUTPUT_BYTES:
                    result["status"] = "runtime_error"
                    result["errorType"] = "OUTPUT_LIMIT"
                    result["error"] = "The image is too large"
                elif png_files:
                    b64 = base64.b64encode(image).decode('ascii')
                    result["actual"] = f"data:image/png;base64,{b64}"
                    result["status"] = "produced"
                else:
                    result["status"] = "no_output"
                    result["error"] = "Program completed but did not produce a .png file"
            else:
                actual = proc.stdout.strip()
                result["actual"] = actual
                if actual == expected_output:
                    result["status"] = "passed"
                else:
                    result["status"] = "failed"
                    result["error"] = f"Expected: '{expected_output}', Got: '{actual}'"

        except Exception as e:
            result["status"] = "error"
            result["errorType"] = "EXECUTION_EXCEPTION"
            result["error"] = str(e)

        results.append(result)

    passed_tests = sum(1 for r in results if r["status"] == "passed")
    total_tests = len(results)
    total_runtime = sum(r["executionTime"] or 0 for r in results)
    average_runtime = total_runtime // total_tests if total_tests > 0 else 0

    verdict = {
      "status": "completed",
      "testResults": results,
      "metrics": {
        "passedTests": passed_tests,
        "totalTests": total_tests,
        "averageRuntime": average_runtime
      }
    }
    print(json.dumps(verdict))

if __name__ == '__main__':
    main()
