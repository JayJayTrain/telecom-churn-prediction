import json
import logging
import os
import re
import urllib.error
import urllib.request

import sqlglot
from sqlglot import exp
from sqlalchemy import create_engine, text
from dotenv import load_dotenv


logger = logging.getLogger(__name__)

load_dotenv()

DATABASE_URL = os.getenv("AI_DATABASE_URL")
OLLAMA_URL = os.getenv(
    "OLLAMA_URL", "http://127.0.0.1:11434/api/chat"
)
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5-coder:3b")

ALLOWED_TABLES = {
    "customers",
    "customer_profiles",
    "customer_usage",
    "churn_predictions",
    "data_imports",
}

SCHEMA = """
Approved PostgreSQL schema (public):

customers:
  customer_id VARCHAR(128) PRIMARY KEY
  customer_name VARCHAR(255)
  created_at TIMESTAMPTZ

customer_profiles:
  customer_id VARCHAR(128) PRIMARY KEY, FK -> customers.customer_id
  phone_number VARCHAR(32)
  date_of_birth DATE
  tenure_months INTEGER
  customer_type VARCHAR(50)
  tariff_plan VARCHAR(100)
  region VARCHAR(100)
  subscription_date DATE
  created_at TIMESTAMPTZ
  updated_at TIMESTAMPTZ

customer_usage:
  id INTEGER PRIMARY KEY
  customer_id VARCHAR(128), FK -> customers.customer_id
  import_id INTEGER, FK -> data_imports.id
  airtime_spend FLOAT
  data_usage_mb FLOAT
  call_minutes FLOAT
  sms_count INTEGER
  mobile_money_transactions INTEGER
  days_since_last_activity INTEGER
  churn BOOLEAN NULL
  imported_at TIMESTAMPTZ

churn_predictions:
  id INTEGER PRIMARY KEY
  customer_id VARCHAR(128), FK -> customers.customer_id
  usage_id INTEGER NULL, FK -> customer_usage.id
  churn_probability FLOAT NULL
  prediction INTEGER
  risk_category VARCHAR(20)
  model_version VARCHAR(100) NULL
  predicted_at TIMESTAMPTZ

data_imports:
  id INTEGER PRIMARY KEY
  filename VARCHAR(255)
  status VARCHAR(30)
  total_records INTEGER
  valid_records INTEGER
  error_message TEXT NULL
  created_at TIMESTAMPTZ

Important:
- customer_usage can have multiple records per customer.
- churn_predictions can have multiple records per customer.
- For latest prediction per customer, use DISTINCT ON (customer_id)
  ordered by predicted_at DESC, id DESC, or a correctly ranked subquery.
- Join prediction usage through churn_predictions.usage_id when analysing
  the usage associated with a prediction.
- customer_profiles currently contains only a subset of customers.
- Risk categories are prediction outputs, not verified churn causes.
- data_imports may be empty.
"""

if not DATABASE_URL:
    logger.warning("AI_DATABASE_URL is not configured")
    engine = None
else:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=2,
        max_overflow=0,
        pool_timeout=5,
    )


def _ask_model(prompt: str, num_predict: int = 100) -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "keep_alive": "10m",
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a PostgreSQL query planner for AICHurn. "
                    "Follow the requested output format exactly. "
                    "Never invent schema names."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        "options": {
            "temperature": 0,
            "num_predict": num_predict,
            "num_ctx": 2048,
        },
    }

    request = urllib.request.Request(
        OLLAMA_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=120) as response:
        result = json.loads(response.read().decode("utf-8"))

    return result.get("message", {}).get("content", "").strip()


def generate_sql(question: str) -> str:
    prompt = f"""
Generate exactly one PostgreSQL SELECT query answering the question.

Schema:
{SCHEMA}

Rules:
- Return SQL only, without markdown or explanation.
- Use only the approved tables and columns.
- Every table alias must be unique within the query.
- Never assign the same alias to two different tables.
- Use c for customers, prof for customer_profiles,
  u for customer_usage, pred for churn_predictions,
  and di for data_imports when aliases are needed.
- customer_profiles contains profile attributes such as region and tariff_plan.
- churn_predictions contains risk_category, prediction,
  churn_probability and predicted_at.
- Do not use CTEs, SELECT INTO, locking clauses, system catalogs,
  file/network functions, or multiple statements.
- Never use INSERT, UPDATE, DELETE, MERGE, or DDL.
- Limit output to at most 100 rows.
- For average, sum, count, minimum, or maximum questions about usage,
  aggregate customer_usage directly unless the question explicitly asks
  about prediction-associated usage.
- Never ORDER BY a non-aggregated column in a query that returns only
  aggregate results.
- For averages, return one aggregate row unless grouping is requested.
- Do not join churn_predictions just to calculate usage statistics.
- For a question about the number of customers in each risk category,
  count only each customer's latest prediction, not historical predictions.
- When selecting a customer's latest prediction, use DISTINCT ON
  (customer_id) ordered by predicted_at DESC NULLS LAST, id DESC,
  or an equivalent correctly ranked subquery.
- Join the usage record associated with a prediction using
  churn_predictions.usage_id when relevant.
- If the schema cannot answer the question, return:
  SELECT 'INSUFFICIENT_SCHEMA' AS result LIMIT 1;

Question:
{question}
"""
    sql = _ask_model(prompt).strip()

    # Robustly remove opening and closing Markdown code fences.
    sql = re.sub(r"^\\s*```[a-zA-Z0-9_-]*\\s*", "", sql)
    sql = re.sub(r"\\s*```\\s*$", "", sql)
    return sql.strip()


def validate_sql(sql: str) -> str:
    # Normalize model output, including Markdown fences.
    sql = sql.strip()

    lines = sql.splitlines()
    if lines and lines[0].strip().startswith("```"):
        lines = lines[1:]
    if lines and lines[-1].strip() == "```":
        lines = lines[:-1]

    sql = "\\n".join(lines).strip()
    sql = sql.replace(r"\n", "\n")

    # Some model responses contain literal backslash-n sequences.
    sql = sql.replace("\\\\n", "\\n")

    if not sql or len(sql) > 12000:
        raise ValueError("Generated SQL is empty or too long.")

    statements = sqlglot.parse(sql, read="postgres")
    if len(statements) != 1 or statements[0] is None:
        raise ValueError("Only one SQL statement is permitted.")

    query = statements[0]

    if not isinstance(query, exp.Select):
        raise ValueError("Only SELECT queries are permitted.")

    if query.args.get("with_") or query.args.get("into") or query.args.get("locks"):
        raise ValueError("CTEs, SELECT INTO, and locking clauses are not permitted.")

    tables = list(query.find_all(exp.Table))
    if not tables:
        raise ValueError("Query must reference an approved application table.")

    for table in tables:
        if table.name.lower() not in ALLOWED_TABLES:
            raise ValueError(f"Table is not approved: {table.name}")
        if table.db and table.db.lower() != "public":
            raise ValueError("Only the public schema is permitted.")
        if table.catalog:
            raise ValueError("Database-qualified table names are not permitted.")

    allowed_functions = {
        "COUNT", "SUM", "AVG", "MIN", "MAX",
        "COALESCE", "NULLIF", "LOWER", "UPPER",
        "ROUND", "ABS", "GREATEST", "LEAST",
        "CONCAT", "CAST", "EXTRACT", "DATE_TRUNC",
        "TO_CHAR",
    }

    for func in query.find_all(exp.Func):
        if isinstance(func, exp.Anonymous):
            name = func.name.upper()
        else:
            name = func.sql_name().upper()

        if name not in allowed_functions:
            raise ValueError(f"SQL function is not approved: {name}")

    return query.sql(dialect="postgres")


def execute_readonly(sql: str) -> dict:
    if engine is None:
        raise RuntimeError("AI_DATABASE_URL is not configured.")

    with engine.begin() as conn:
        # Explicitly enforce read-only mode for this transaction.
        conn.execute(text("SET TRANSACTION READ ONLY"))
        conn.execute(text("SET LOCAL statement_timeout = '5s'"))

        result = conn.execute(text(sql))
        columns = list(result.keys())
        fetched_rows = result.fetchmany(101)
        truncated = len(fetched_rows) > 100
        rows = fetched_rows[:100]

        return {
            "columns": columns,
            "row_count": len(rows),
            "truncated": truncated,
            "rows": [
                {
                    key: str(value) if value is not None else None
                    for key, value in zip(columns, row)
                }
                for row in rows
            ],
        }


def answer_schema_question(question: str) -> tuple[str | None, str]:
    """Generate, validate, and execute one read-only query."""
    try:
        generated_sql = generate_sql(question)

        if "INSUFFICIENT_SCHEMA" in generated_sql.upper():
            return (
                "The available database schema does not contain enough "
                "information to answer that question reliably.",
                "Schema-aware query checked the approved application schema.",
            )

        safe_sql = validate_sql(generated_sql)
        result = execute_readonly(safe_sql)

        if not result["rows"]:
            answer = "The database query returned no matching records."
        else:
            display_rows = result["rows"][:10]
            lines = [
                "- " + "; ".join(
                    f"{key}: {value if value is not None else 'NULL'}"
                    for key, value in row.items()
                )
                for row in display_rows
            ]
            answer = (
                f"The query returned {result['row_count']} row(s).\n"
                + "\n".join(lines)
            )

            if result["truncated"]:
                answer += (
                    "\\nShowing the first 10 rows; the result was capped "
                    "at 100 rows."
                )

        basis = (
            "Schema-aware read-only PostgreSQL query against the approved "
            "application tables. Results were obtained from the live database."
        )
        return answer, basis

    except Exception:
        logger.exception("AICHurn schema-aware query failed")
        return (
            None,
            "The schema-aware query could not be safely generated or executed.",
        )
