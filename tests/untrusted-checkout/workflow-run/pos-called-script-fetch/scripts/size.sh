#!/bin/bash
set -e
git fetch origin "$HEAD_SHA"
git checkout --detach FETCH_HEAD
./gradlew assemble
