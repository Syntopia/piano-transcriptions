const drop = document.querySelector('#drop');
const input = document.querySelector('#file');
const button = document.querySelector('button');
const progress = document.querySelector('progress');
const statusLine = document.querySelector('[role=status]');

function report(message, error = false) {
  statusLine.classList.toggle('error', error);
  statusLine.textContent = message;
  if (error) console.error(message);
  else console.info(message);
}

function upload(files) {
  if (button.disabled) return;
  if (files.length !== 1) return report('Choose one audio file at a time.', true);
  const file = files[0];
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!input.accept.split(',').includes(extension)) {
    return report('Choose one of the audio formats listed above.', true);
  }
  if (!file.size) return report('This file is empty. Choose another file.', true);

  const request = new XMLHttpRequest();
  request.open('POST', '/upload/');
  request.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
  request.upload.onprogress = event => {
    if (event.lengthComputable) progress.value = 100 * event.loaded / event.total;
  };
  request.onload = () => {
    if (request.status === 201) report('Saved to ' + request.responseText);
    else report(request.responseText, true);
  };
  request.onerror = () => report('Upload failed. Check that the local server is running.', true);
  request.onloadend = () => {
    button.disabled = false;
    progress.hidden = true;
  };
  button.disabled = true;
  progress.hidden = false;
  progress.value = 0;
  report('Saving ' + file.name + '…');
  request.send(file);
}

button.onclick = () => input.click();
input.onchange = () => {
  upload(input.files);
  input.value = '';
};
document.ondragover = event => {
  event.preventDefault();
  drop.classList.toggle('active', !button.disabled);
};
document.ondragleave = event => {
  if (!event.relatedTarget) drop.classList.remove('active');
};
document.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('active');
  upload(event.dataTransfer.files);
};
