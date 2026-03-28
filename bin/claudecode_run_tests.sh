#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TESTS_DIR="$PROJECT_ROOT/tests"
ELECTRON_DIR="$PROJECT_ROOT/electron-app"

SPECIFIC_TEST="$1"

echo "========================================="
echo "CashPulse Test Runner"
echo "========================================="

run_jest_test() {
    local test_path="$1"
    local test_id="$2"
    echo ""
    echo "--- Running $test_id ---"
    cd "$PROJECT_ROOT"
    npx --prefix "$ELECTRON_DIR" jest --config "$PROJECT_ROOT/jest.config.js" "$test_path" --no-cache --forceExit 2>&1 || true
    echo "--- $test_id complete ---"
}

if [ -n "$SPECIFIC_TEST" ]; then
    if [ -d "$TESTS_DIR/unit_tests/$SPECIFIC_TEST" ]; then
        run_jest_test "$TESTS_DIR/unit_tests/$SPECIFIC_TEST/$SPECIFIC_TEST.test.js" "$SPECIFIC_TEST"
    elif [ -d "$TESTS_DIR/subsystem_tests/$SPECIFIC_TEST" ]; then
        run_jest_test "$TESTS_DIR/subsystem_tests/$SPECIFIC_TEST/$SPECIFIC_TEST.test.js" "$SPECIFIC_TEST"
    elif [ -d "$TESTS_DIR/system_tests/$SPECIFIC_TEST" ]; then
        run_jest_test "$TESTS_DIR/system_tests/$SPECIFIC_TEST/$SPECIFIC_TEST.spec.js" "$SPECIFIC_TEST"
    else
        echo "ERROR: Test $SPECIFIC_TEST not found"
        exit 1
    fi
    exit 0
fi

echo ""
echo "Running all unit tests..."
for test_dir in "$TESTS_DIR"/unit_tests/*/; do
    test_id=$(basename "$test_dir")
    test_file="$test_dir/${test_id}.test.js"
    if [ -f "$test_file" ]; then
        run_jest_test "$test_file" "$test_id"
    fi
done

echo ""
echo "Running all subsystem tests..."
for test_dir in "$TESTS_DIR"/subsystem_tests/*/; do
    test_id=$(basename "$test_dir")
    test_file="$test_dir/${test_id}.test.js"
    if [ -f "$test_file" ]; then
        run_jest_test "$test_file" "$test_id"
    fi
done

echo ""
echo "Running all system tests..."
for test_dir in "$TESTS_DIR"/system_tests/*/; do
    test_id=$(basename "$test_dir")
    test_file="$test_dir/${test_id}.spec.js"
    if [ -f "$test_file" ]; then
        run_jest_test "$test_file" "$test_id"
    fi
done

echo ""
echo "========================================="
echo "All tests complete."
echo "========================================="
