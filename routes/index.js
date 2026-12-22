
var express = require('express');
var router = express.Router();

// Temporary in-memory rate limiter
var submissions = new Map();

router.get('/', function(req, res) {
  res.render('index', { title: 'Home' });
});

router.get('/about', function(req, res) {
  res.render('about', { title: 'About' });
});

router.get('/experience', function(req, res) {
  res.render('experience', { title: 'Professional Experience' });
});

router.get('/projects', function(req, res) {
  res.render('projects', { title: 'Projects' });
});

router.get('/skills', function(req, res) {
  res.render('skills', { title: 'Skills' });
});

router.get('/contact', function(req, res) {
  res.render('contact', {
    title: 'Contact',
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY
  });
});

// Validate contact form and verify Cloudflare Turnstile
router.post('/contact/prepare', async function(req, res) {
  var name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  var email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  var message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  var website = typeof req.body.website === 'string' ? req.body.website.trim() : '';
  var turnstileToken = typeof req.body.turnstileToken === 'string'
    ? req.body.turnstileToken
    : '';

  // Honeypot protection
  if (website) {
    return res.status(400).json({
      error: 'Submission rejected.'
    });
  }

  // Rate limit: maximum 5 attempts per 15 minutes per IP
  var ip = req.ip;
  var now = Date.now();
  var limit = submissions.get(ip);

  if (limit && now - limit.start < 15 * 60 * 1000) {
    if (limit.count >= 5) {
      return res.status(429).json({
        error: 'Too many attempts. Please try again later.'
      });
    }

    limit.count++;
  } else {
    submissions.set(ip, {
      start: now,
      count: 1
    });
  }

  // Name validation
  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({
      error: 'Name must be between 2 and 80 characters.'
    });
  }

  // Email format validation
  var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  if (email.length > 254 || !emailPattern.test(email)) {
    return res.status(400).json({
      error: 'Please enter a valid email address.'
    });
  }

  // Message validation
  if (message.length < 10 || message.length > 3000) {
    return res.status(400).json({
      error: 'Message must be between 10 and 3000 characters.'
    });
  }

  // Check that Turnstile keys and token exist
  if (!process.env.TURNSTILE_SECRET_KEY || !turnstileToken) {
    return res.status(400).json({
      error: 'Please complete the Cloudflare verification and try again.'
    });
  }

  // Verify the token directly with Cloudflare
  try {
    var verificationBody = new URLSearchParams();

    verificationBody.append(
      'secret',
      process.env.TURNSTILE_SECRET_KEY
    );

    verificationBody.append('response', turnstileToken);
    verificationBody.append('remoteip', ip);

    var verificationResponse = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: verificationBody
      }
    );

    if (!verificationResponse.ok) {
      throw new Error('Cloudflare verification service unavailable.');
    }

    var verificationResult = await verificationResponse.json();

    if (!verificationResult.success) {
      return res.status(400).json({
        error: 'Cloudflare verification failed. Please try again.'
      });
    }

  } catch (error) {
    console.error('Turnstile verification error:', error.message);

    return res.status(503).json({
      error: 'Verification is temporarily unavailable. Please try again.'
    });
  }

  // Prepare Gmail compose link after successful verification
  var subject = 'Portfolio enquiry from ' + name;

  var body =
    'Name: ' + name +
    '\nReply email: ' + email +
    '\n\n' + message;

  var params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: 'shariqhaider16@gmail.com',
    su: subject,
    body: body
  });

  res.json({
    success: true,
    composeUrl: 'https://mail.google.com/mail/?' + params.toString()
  });
});

module.exports = router;