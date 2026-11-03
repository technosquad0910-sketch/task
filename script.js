document.addEventListener('DOMContentLoaded', () => {

  // Плавный скролл при клике на главный CTA баттон
  const ctaButton = document.getElementById('cta-btn');
  ctaButton.addEventListener('click', () => {
    document.getElementById('features').scrollIntoView({ behavior: 'smooth' });
  });

  // Обработка отправки формы
  const form = document.getElementById('contact-form');
  const statusMsg = document.getElementById('status-msg'); // <--- ВНИМАНИЕ!

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    // Симуляция успешной отправки
    statusMsg.textContent = 'Спасибо! Ваше сообщение успешно отправлено.';
    form.reset();
  });

});