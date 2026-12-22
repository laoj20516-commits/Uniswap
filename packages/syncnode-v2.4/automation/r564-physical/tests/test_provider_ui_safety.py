import copy
import unittest

from controller.r563_safety import (
    PROVIDER_UI_STEP_ALLOWLIST,
    validate_config,
    validate_provider_ui_config,
)

BASE = {
    'track': 'provider_ui_taps',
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
            'name': 'system_deeplink_continue',
            'template': 'templates/deeplink_continue.png',
            'after_template': 'templates/deeplink_continued.png',
        },
        {
            'name': 'provider_share_address_continue',
            'template': 'templates/provider_share_continue.png',
            'after_template': 'templates/provider_share_continued.png',
        },
    ],
}


class ProviderUiSafetyTests(unittest.TestCase):
    def test_allowlist_accepted(self):
        self.assertEqual(len(validate_provider_ui_config(copy.deepcopy(BASE))), 2)
        self.assertIn('system_deeplink_continue', PROVIDER_UI_STEP_ALLOWLIST)

    def test_ordinary_nav_rejects_provider_track(self):
        with self.assertRaises(ValueError):
            validate_config(copy.deepcopy(BASE))

    def test_missing_track(self):
        c = copy.deepcopy(BASE)
        del c['track']
        with self.assertRaises(ValueError):
            validate_provider_ui_config(c)

    def test_non_allowlisted_step(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][0]['name'] = 'open_app_menu'
        with self.assertRaises(ValueError):
            validate_provider_ui_config(c)

    def test_hard_block_template(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][0]['template'] = 'templates/password_prompt.png'
        with self.assertRaises(ValueError):
            validate_provider_ui_config(c)

    def test_allow_word_in_template_rejected(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'][1]['template'] = 'templates/allow_button.png'
        with self.assertRaises(ValueError):
            validate_provider_ui_config(c)

    def test_sign_step_not_allowlisted(self):
        c = copy.deepcopy(BASE)
        c['navigation_steps'] = [{
            'name': 'sign_active3',
            'template': 'templates/a.png',
            'after_template': 'templates/b.png',
        }]
        with self.assertRaises(ValueError):
            validate_provider_ui_config(c)


if __name__ == '__main__':
    unittest.main()
