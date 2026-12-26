import unittest

from b3_reader.__main__ import only_copy


class OnlyCopyTest(unittest.TestCase):
    def test_a_second_copy_is_refused_until_the_first_ends(self):
        first = only_copy(8398)
        self.assertIsNotNone(first)
        self.assertIsNone(only_copy(8398))
        first.close()
        again = only_copy(8398)
        self.assertIsNotNone(again)
        again.close()
