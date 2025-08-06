// utils/timeUtils.js

function isValidTime(timeStr) {
    const regex = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/;
    return regex.test(timeStr);
  }
  
  function fixTimeFormat(timeStr) {
    if (!timeStr) return "";
    timeStr = timeStr.trim();
    // Se o formato for "HH:mm", acrescenta os segundos
    if (timeStr.length === 5 && timeStr[2] === ":") {
      return timeStr + ":00";
    }
    return timeStr;
  }
  
  function timeStringToDate(timeStr) {
    const [hours, minutes, seconds] = timeStr.split(":").map(Number);
    return new Date(Date.UTC(1970, 0, 1, hours, minutes, seconds || 0));
  }
  
  module.exports = { isValidTime, fixTimeFormat, timeStringToDate };
  