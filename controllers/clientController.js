'use strict';

/**
 * Client controller — profile read/update for the signed-in client.
 * Identity ALWAYS comes from the session, never from the request body.
 */

const { get, execute } = require('../config/database');
const { asyncHandler, ApiError } = require('../middleware/errorMiddleware');

const SELECT_PROFILE =
  'SELECT id, name, email, phone, address, city, state, profile_image, role, is_active, created_at ' +
  'FROM users WHERE id = ?';

/* GET /api/client/profile ------------------------------------------------- */
const getProfile = asyncHandler(async (req, res) => {
  const user = await get(SELECT_PROFILE, [req.user.id]);
  if (!user) throw new ApiError(404, 'Your account could not be found.');

  res.json({ success: true, data: { user } });
});

/* PUT /api/client/profile ------------------------------------------------- */
const updateProfile = asyncHandler(async (req, res) => {
  const { name, phone, address, city, state } = req.body;

  if (!name || !String(name).trim()) {
    throw new ApiError(400, 'Please enter your name.');
  }

  await execute(
    'UPDATE users SET name = ?, phone = ?, address = ?, city = ?, state = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [
      String(name).trim(),
      phone || null,
      address || null,
      city || null,
      state || null,
      req.user.id
    ]
  );

  const user = await get(SELECT_PROFILE, [req.user.id]);
  res.json({
    success: true,
    message: 'Your profile has been updated.',
    data: { user }
  });
});

module.exports = { getProfile, updateProfile };
