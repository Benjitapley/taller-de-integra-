"""Offline checks for the Kubero historical migration adapter."""

import hashlib
import json
from pathlib import Path
import re
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import kubero_historical as kubero
import historical_load as historical


class KuberoPlan(unittest.TestCase):
    def test_canonical_plan_uses_one_external_transaction_and_no_pod_files(self):
        sql = kubero.installation()
        self.assertNotRegex(sql, r"(?m)^(?:BEGIN|COMMIT|ROLLBACK)[^\n]*;\s*$")
        self.assertNotIn("/scrum101/", sql)
        self.assertNotIn("roomies_scrum101_disposable", sql)
        self.assertNotIn("\\ir", sql)
        self.assertIn("FROM pg_stat_ssl", sql)
        self.assertIn("7713241664464461876", sql)

    def test_auth_001_still_uses_reviewed_source_hash(self):
        sql = kubero.expand(kubero.ROOT / "020-auth-base.sql")
        encoded = re.search(r"decode\('([0-9a-f]+)','hex'\)", sql)[1]
        source = (kubero.ROOT / "upstream/001_auth_users_schema.up.sql").read_bytes()
        self.assertEqual(bytes.fromhex(encoded), source)
        self.assertIn(hashlib.sha256(source.replace(b"\r\n", b"\n")).hexdigest(), sql)

    def test_copy_transport_and_match_exclusion(self):
        payload = {table: [{"synthetic": index} for index in range(count)]
                   for table, _, count, _, _ in historical.TABLES if not table.startswith("match_conexion.")}
        raw = json.dumps(payload).encode()
        sql = historical.load_sql(raw, None, kubero.GUARD, "", copy_payload=True)
        self.assertIn("\\copy historical_input FROM STDIN\n" + raw.hex() + "\n\\.\n", sql)
        self.assertNotIn("INSERT INTO match_conexion.", sql)
        self.assertIn("total<>396", sql)
        self.assertNotIn("COMMIT;", sql)
        self.assertEqual(kubero.reconciliation(raw).count("jsonb_agg("), 6)
        payload["match_conexion.conexion"] = [{"synthetic": 1}]
        with self.assertRaisesRegex(ValueError, "Proyección incompleta"):
            historical.load_sql(json.dumps(payload).encode(), None, kubero.GUARD, "", copy_payload=True)

    def test_apply_limits_server_logging_before_copy_in_same_transaction(self):
        payload = {table: [{"synthetic": n} for n in range(count)]
                   for table, _, count, _, _ in historical.TABLES if not table.startswith("match_conexion.")}
        raw = json.dumps(payload).encode()
        result = "\n".join(f"{table}|{len(rows)}|{'0' * 64}" for table, rows in payload.items())
        connect = Mock(side_effect=[result, result])

        with patch("builtins.print"):
            kubero.apply_projection(raw, "", connect)

        write, verify = (call.args[0] for call in connect.call_args_list)
        logging = "SET LOCAL log_min_messages='panic';"
        self.assertTrue(write.startswith("BEGIN;"))
        self.assertEqual(write.count(logging), 1)
        self.assertLess(write.index(logging), write.index("\\copy historical_input FROM STDIN"))
        self.assertTrue(write.rstrip().endswith("COMMIT;"))
        self.assertTrue(verify.startswith("BEGIN READ ONLY;"))
        self.assertTrue(verify.rstrip().endswith("ROLLBACK;"))
        self.assertNotIn(logging, verify)


if __name__ == "__main__":
    unittest.main()
