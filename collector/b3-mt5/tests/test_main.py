import tempfile
import unittest
from pathlib import Path

from b3_reader.__main__ import configure_profit, load_profit, only_copy


class OnlyCopyTest(unittest.TestCase):
    def test_a_second_copy_is_refused_until_the_first_ends(self):
        first = only_copy(8398)
        self.assertIsNotNone(first)
        self.assertIsNone(only_copy(8398))
        first.close()
        again = only_copy(8398)
        self.assertIsNotNone(again)
        again.close()


class ProfitConfigTest(unittest.TestCase):
    def test_saves_everything_but_the_secret(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(load_profit(Path(d)))
            answers = iter([r'"C:\dll\Win64\ProfitDLL.dll"', " chave ", "usuario"])
            configure_profit(Path(d), lambda _: next(answers), lambda _: True)
            self.assertEqual(load_profit(Path(d)), {"dll": r"C:\dll\Win64\ProfitDLL.dll", "key": "chave", "user": "usuario"})
            self.assertEqual((Path(d) / "profit.json").stat().st_mode & 0o777, 0o600)

    def test_refuses_a_missing_dll(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaisesRegex(ValueError, "Win64"):
                configure_profit(Path(d), lambda _: "nada.dll", lambda _: False)
            self.assertIsNone(load_profit(Path(d)))
