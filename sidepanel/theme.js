// T44 The theme the user chose, set before the first paint (a classic script in <head>). Light is the default.
document.documentElement.dataset.theme = localStorage.getItem('tw-theme') === 'dark' ? 'dark' : 'light';
