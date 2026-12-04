
function initMap(){
  if(typeof L==='undefined'){
    text('status','MAP LIBRARY UNAVAILABLE');
    return;
  }

  map=L.map('map',{
    zoomControl:false,
    scrollWheelZoom:false,
    dragging:false,
    doubleClickZoom:false,
    boxZoom:false,
    keyboard:false,
    attributionControl:true,
    zoomSnap:.25
  });

  L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom:18,
      attribution:'&copy; OpenStreetMap contributors'
    }
  ).addTo(map);

  map.setView([39.5,-98.5],4);
}
