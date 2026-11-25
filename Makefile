.PHONY: test eval
test:
	node --test tests/unit.test.mjs tests/reliability.test.mjs
eval:
	python3 eval/run.py
