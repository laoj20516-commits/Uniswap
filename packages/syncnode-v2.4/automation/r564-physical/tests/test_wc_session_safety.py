import copy
import unittest

from controller.r563_safety import (
    WC_SESSION_STEP_ALLOWLIST,
    validate_config,
    validate_provider_ui_config,
    validate_wc_session_config,
)

BASE = {
    'track': 'wc_session_taps',
    'confidence': 0.94,
    'stable_frames': 5,
    'step_timeout': 25,
    'cooldown_seconds': 2,
    'calibration': {
        'image_points': [[100, 100], [900, 100], [100, 1700], [900, 1700]],
        'servo_points': [[30, 40], [140, 40], [30, 140], [140, 140]],
    },
    'navigation_steps': [
        {
            'name': 'wc_domain_continue',
            'template': 'templates/wc_domain_continue.png',
            'after_template': 'templates/wc_domain_continued.png',
        },
        {
            'name': 'wc_pair_continue',
            'template': 'templates/wc_pair_continue.png',
            'after_template': 'templates/wc_pair_continued.png',
        },
        {
            'name': 'wc_login_message_continue',
            'template': 'templates/wc_login_message_continue.png',
            'after_template': 'templates/wc_login_message_continued.png',
        },
    ],
}


class WcSessionSafetyTests(unittest.TestCase):
    def test_allowlist_accepted(self):
        self.assertEqual(len(validate_wc_session_config(copy.deepcopy(BASE))), 3)
        self.assertIn('wc_login_message_continue', WC_SESSION_STEP_ALLOWLIST)

    def test_ordinary_nav_rejects_wc_track(self):
        with self.assertRaises(ValueError):
            validate_config(copy.deepcopy(BASE))

    def test_provider_ui_rejects_wc_track(self):
        with self.assertRaises(ValueError):
            validate_provider_ui_config(copy.deepcopy(BASE))

    def test_missing_track(self):
        c = copy.deepcopy(BASE)
        del c['track']
        with self.assertRaises(ValueError):
            validate_wc_session_config(c)

    def test_non_allowlisted_step(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][0]['name'] = 'open_app_menu'
        with self.assertRaises(ValueError):
            validate_wc_session_config(c)

    def test_password_template_rejected(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][0]['template'] = 'templates/password_prompt.png'
        with self.assertRaises(ValueError):
            validate_wc_session_config(c)

    def test_sign_word_in_template_rejected(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][2]['template'] = 'templates/wc_sign_button.png'
        with self.assertRaises(ValueError):
            validate_wc_session_config(c)

    def test_active3_step_not_allowlisted(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'] = [{
            'name': 'active3_broadcast',
            'template': 'templates/a.png',
            'after_template': 'templates/b.png',
        }]
        with self.assertRaises(ValueError):
            validate_wc_session_config(c)


if __name__ == '__main__':
    unittest.main()
