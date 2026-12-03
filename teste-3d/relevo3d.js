/* O terreno do relevo (formato 2 do link) desenhado em 3D num canvas, sem biblioteca e sem satélite.
   Par de cwf/relevo_3d.py na Estação CWF: as mesmas cores, o mesmo sol e a mesma conta da vista.
   Um dedo gira e inclina; dois dedos aproximam; duplo toque volta à vista do papel. */
(function (raiz) {
  'use strict';
  var TERRENO = [[79, 122, 58], [143, 174, 82], [217, 207, 122], [199, 154, 85], [154, 106, 63]];
  var PAREDE = [150, 132, 112];
  var PASSOS_MALHA = [25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
  var BASE = 6;
  var FOLGA_PISO = 0.12;
  var FEICAO = { estrada: '#F28C28', agua: '#2EC4F0' };

  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  function cor(t, luz) {
    t = Math.min(Math.max(t, 0), 1) * (TERRENO.length - 1);
    var i = Math.min(Math.floor(t), TERRENO.length - 2);
    return [0, 1, 2].map(function (k) {
      return Math.min(255, Math.floor((TERRENO[i][k] + (TERRENO[i + 1][k] - TERRENO[i][k]) * (t - i)) * luz));
    });
  }

  function milhar(v) { return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /* Triângulos da grade: a célula com os 4 nós dá dois; com 3, um. Devolve também a beirada (arestas de um só). */
  function malhar(d) {
    var pontos = [], i, j;
    for (i = 0; i < d.z.length; i++) {
      pontos.push(d.z[i] === null ? null : [(i % d.nx) * d.passo, Math.floor(i / d.nx) * d.passo, d.z[i]]);
    }
    var faces = [], usos = {};
    function juntar(a, b, c) {
      faces.push([a, b, c]);
      [[a, b], [b, c], [c, a]].forEach(function (e) {
        var k = Math.min(e[0], e[1]) + ':' + Math.max(e[0], e[1]);
        usos[k] = usos[k] ? null : e;
        if (usos[k] === null) usos[k] = 'dentro';
      });
    }
    for (j = 0; j < d.ny - 1; j++) {
      for (i = 0; i < d.nx - 1; i++) {
        var a = j * d.nx + i, q = [a, a + 1, a + d.nx + 1, a + d.nx];
        var tem = q.filter(function (k) { return pontos[k]; });
        if (tem.length === 4) { juntar(q[0], q[1], q[2]); juntar(q[0], q[2], q[3]); }
        else if (tem.length === 3) juntar(tem[0], tem[1], tem[2]);
      }
    }
    var beirada = Object.keys(usos).filter(function (k) { return usos[k] !== 'dentro'; })
      .map(function (k) { return usos[k]; });
    return { pontos: pontos, faces: faces, beirada: beirada };
  }

  /* A altitude no ponto (x, y) pela grade (bilinear nos nós que existem); null fora do terreno. */
  function altura(d, x, y) {
    var fx = x / d.passo, fy = y / d.passo;
    var i = Math.min(Math.max(Math.floor(fx), 0), d.nx - 2), j = Math.min(Math.max(Math.floor(fy), 0), d.ny - 2);
    var u = fx - i, v = fy - j, soma = 0, peso = 0;
    [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]].forEach(function (c) {
      var z = d.z[(j + c[1]) * d.nx + i + c[0]];
      if (z !== null && z !== undefined && c[2] > 0) { soma += z * c[2]; peso += c[2]; }
    });
    return peso > 0.5 ? soma / peso : null;
  }

  /* "LXXG-V-0826" vira "V-0826", como na folha. */
  function curto(codigo) {
    var p = codigo.split('-');
    return p.length >= 3 ? p.slice(1).join('-') : codigo;
  }

  /* A barra de cores do terreno, para a legenda do cartão (CSS). */
  function gradiente() {
    return 'linear-gradient(to right, ' + TERRENO.map(function (c, i) {
      return rgb(c) + ' ' + Math.round(100 * i / (TERRENO.length - 1)) + '%';
    }).join(', ') + ')';
  }

  /* As linhas da malha UTM num piso plano na altura z, sob o bloco, justo no terreno (uma folga só):
     [{rotulo, a, b}], em metros a partir de e0, n0. */
  function malhaUtm(d, z) {
    var largo = (d.nx - 1) * d.passo, alto = (d.ny - 1) * d.passo, lado = Math.max(largo, alto);
    var passo = PASSOS_MALHA.filter(function (p) { return p * 6 >= lado; })[0] || PASSOS_MALHA[PASSOS_MALHA.length - 1];
    var xs = [], ys = [];                     // a extensão dos nós que têm terreno
    d.z.forEach(function (h, i) {
      if (h === null) return;
      xs.push((i % d.nx) * d.passo);
      ys.push(Math.floor(i / d.nx) * d.passo);
    });
    function faixa(origem, valores) {
      var f = passo * FOLGA_PISO;
      return [origem + Math.min.apply(null, valores) - f, origem + Math.max.apply(null, valores) + f];
    }
    var fe = faixa(d.e0, xs), fn = faixa(d.n0, ys), saida = [], v;
    for (v = Math.ceil(fe[0] / passo) * passo; v <= fe[1]; v += passo) {
      saida.push({ rotulo: 'E ' + milhar(v), a: [v - d.e0, fn[0] - d.n0, z], b: [v - d.e0, fn[1] - d.n0, z] });
    }
    for (v = Math.ceil(fn[0] / passo) * passo; v <= fn[1]; v += passo) {
      saida.push({ rotulo: 'N ' + milhar(v), a: [fe[0] - d.e0, v - d.n0, z], b: [fe[1] - d.e0, v - d.n0, z] });
    }
    var cantos = [[fe[0], fn[0]], [fe[1], fn[0]], [fe[1], fn[1]], [fe[0], fn[1]]].map(function (p) {
      return [p[0] - d.e0, p[1] - d.n0, z];
    });
    cantos.forEach(function (p, i) { saida.push({ rotulo: null, a: p, b: cantos[(i + 1) % 4] }); });
    saida.passo = passo;
    return saida;
  }

  function criar(canvas, d) {
    var m = malhar(d);
    var zs = d.z.filter(function (z) { return z !== null; });
    var zmin = Math.min.apply(null, zs), zmax = Math.max.apply(null, zs);
    var cx = 0, cy = 0;
    d.contorno.forEach(function (p) { cx += p[0] / d.contorno.length; cy += p[1] / d.contorno.length; });
    var vista = { az: d.azimute, el: 34, zoom: 1, dx: 0, dy: 0 };
    var sol = [-0.5, -0.5, 0.7], solN = Math.hypot(sol[0], sol[1], sol[2]);
    var ex = d.exagero, chao = zmin - BASE / ex, linhas = malhaUtm(d, chao);

    var pintadas = m.faces.map(function (f) {
      var a = m.pontos[f[0]], b = m.pontos[f[1]], c = m.pontos[f[2]];
      var e1 = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * ex], e2 = [c[0] - a[0], c[1] - a[1], (c[2] - a[2]) * ex];
      var n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      var luz = Math.max(0, (n[0] * sol[0] + n[1] * sol[1] + n[2] * sol[2]) / (Math.hypot(n[0], n[1], n[2]) * solN || 1));
      var t = ((a[2] + b[2] + c[2]) / 3 - d.minima) / (d.maxima - d.minima || 1);   // a escala é a do imóvel
      return { p: [a, b, c], cor: rgb(cor(t, 0.55 + 0.5 * luz)) };
    });
    m.beirada.forEach(function (e) {
      var a = m.pontos[e[0]], b = m.pontos[e[1]];
      pintadas.push({ p: [a, b, [b[0], b[1], chao], [a[0], a[1], chao]], cor: rgb(PAREDE) });
    });

    /* Os lados que são estrada ou água, deslocados para fora: [{tipo, a, b}]. */
    var margens = [];
    (function () {
      var C = d.contorno, area2 = 0, largo = 0;
      C.forEach(function (a, i) {
        var b = C[(i + 1) % C.length];
        area2 += a[0] * b[1] - b[0] * a[1];
        largo = Math.max(largo, Math.abs(a[0] - C[0][0]), Math.abs(a[1] - C[0][1]));
      });
      var sinal = area2 > 0 ? 1 : -1, afasta = largo * 0.016;
      C.forEach(function (a, i) {
        var tipo = d.lados[i], b = C[(i + 1) % C.length], dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!tipo || dist < 1e-6) return;
        var nx = sinal * (b[1] - a[1]) / dist * afasta, ny = -sinal * (b[0] - a[0]) / dist * afasta;
        var n = Math.max(1, Math.ceil(dist / d.passo)), antes = null;
        for (var k = 0; k <= n; k++) {
          var t = k / n, x = a[0] + (b[0] - a[0]) * t + nx, y = a[1] + (b[1] - a[1]) * t + ny;
          var h = altura(d, x, y), p = [x, y, h === null ? a[2] + (b[2] - a[2]) * t : h];
          if (antes) margens.push({ tipo: tipo, a: antes, b: p });
          antes = p;
        }
      });
    })();
    var escolhido = null, pontos = [];          // o vértice tocado; onde cada um caiu na tela

    function desenhar() {
      var dpr = raiz.devicePixelRatio || 1;
      var larg = canvas.clientWidth, alt = canvas.clientHeight;
      if (canvas.width !== Math.round(larg * dpr)) canvas.width = Math.round(larg * dpr);
      if (canvas.height !== Math.round(alt * dpr)) canvas.height = Math.round(alt * dpr);
      var g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#FFFFFF';
      g.fillRect(0, 0, larg, alt);
      var az = vista.az * Math.PI / 180, el = vista.el * Math.PI / 180;
      var ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
      function girar(p) {
        var dx = p[0] - cx, dy = p[1] - cy, dz = (p[2] - zmin) * ex;
        var u = dx * ca - dy * sa, fundo = dx * sa + dy * ca;
        return [u, fundo * se + dz * ce, fundo * ce - dz * se];
      }
      var itens = [];
      function juntar(tipo, pontos, tinta, adiante) {
        var q = pontos.map(girar), dist = 0;
        q.forEach(function (p) { dist += p[2] / q.length; });
        itens.push({ d: dist - (adiante || 0), tipo: tipo, q: q, cor: tinta });
      }
      pintadas.forEach(function (f) { juntar('face', f.p, f.cor); });
      var frente = d.passo * 0.6;
      d.contorno.forEach(function (a, i) {
        var b = d.contorno[(i + 1) % d.contorno.length];
        var n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d.passo));
        for (var k = 0; k < n; k++) {
          var par = [k / n, (k + 1) / n].map(function (t) {
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          });
          juntar('perimetro', par, '#141A1F', frente);
        }
      });
      margens.forEach(function (s) { juntar(s.tipo, [s.a, s.b], FEICAO[s.tipo], frente); });
      itens.sort(function (a, b) { return b.d - a.d; });
      // a malha é o fundo: entra antes de tudo, nunca por cima do terreno
      var rotulos = [];
      itens = linhas.map(function (l) {
        var a = girar(l.a), b = girar(l.b), perto = a[2] <= b[2] ? a : b, longe = perto === a ? b : a;
        var dist = Math.hypot(perto[0] - longe[0], perto[1] - longe[1]) || 1;
        if (l.rotulo) rotulos.push({ texto: l.rotulo, lado: perto[0] >= longe[0] ? 1 : -1, p: [0, 1].map(function (i) {
          return perto[i] + (perto[i] - longe[i]) / dist * linhas.passo * 0.08;
        }) });
        return { tipo: 'malha', q: [a, b], cor: '#9AA2AC' };
      }).concat(itens);
      var u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      itens.forEach(function (it) {
        it.q.forEach(function (p) {
          u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]);
        });
      });
      // o terreno fica na parte de cima, livre do cartão de dados
      var util = alt * 0.62, topo = 56;
      var k = vista.zoom * Math.min((larg - 44) / (u1 - u0 || 1), (util - topo) / (v1 - v0 || 1));
      function tela(p) {
        return [larg / 2 + vista.dx + (p[0] - (u0 + u1) / 2) * k,
                topo + (util - topo) / 2 + vista.dy - (p[1] - (v0 + v1) / 2) * k];
      }
      g.lineJoin = 'round';
      g.lineCap = 'round';
      itens.forEach(function (it) {
        g.beginPath();
        it.q.forEach(function (p, i) {
          var t = tela(p);
          if (i) g.lineTo(t[0], t[1]); else g.moveTo(t[0], t[1]);
        });
        if (it.tipo === 'face') {
          g.closePath();
          g.fillStyle = g.strokeStyle = it.cor;
          g.lineWidth = 0.6;
          g.fill();
          g.stroke();
        } else {
          g.strokeStyle = it.cor;
          g.lineWidth = it.tipo === 'perimetro' ? 2 : (FEICAO[it.tipo] ? 3 : 0.7);
          g.stroke();
        }
      });
      g.font = '11px system-ui, sans-serif';
      var ocupado = [];
      rotulos.forEach(function (l) {
        var t = tela(l.p), w = g.measureText(l.texto).width;
        var x0 = l.lado > 0 ? t[0] : t[0] - w;
        var preso = Math.min(Math.max(x0, 3), larg - w - 3);     // o rótulo nunca sai da tela
        t = [t[0] + preso - x0, t[1]];
        x0 = preso;
        var caixa = [x0 - 2, t[1] - 12, x0 + w + 2, t[1] + 2];
        g.textAlign = l.lado > 0 ? 'left' : 'right';
        if (ocupado.some(function (o) {
          return caixa[0] < o[2] && o[0] < caixa[2] && caixa[1] < o[3] && o[1] < caixa[3];
        })) return;
        ocupado.push(caixa);
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(255,255,255,.85)';
        g.strokeText(l.texto, t[0], t[1]);
        g.fillStyle = '#333B44';
        g.fillText(l.texto, t[0], t[1]);
      });
      // os vértices: o ponto sempre; o código quando não encosta noutro (aproximar mostra mais)
      pontos = d.contorno.map(function (p) { return tela(girar(p)); });
      g.textAlign = 'center';
      var nomes = [];
      pontos.forEach(function (t, i) {
        g.fillStyle = '#06183C';
        g.beginPath();
        g.arc(t[0], t[1], i === escolhido ? 5 : 2.2, 0, 2 * Math.PI);
        g.fill();
        if (!d.codigos.length) return;
        var nome = curto(d.codigos[i]), w = g.measureText(nome).width;
        var caixa = [t[0] - w / 2 - 2, t[1] - 17, t[0] + w / 2 + 2, t[1] - 4];
        if (nomes.concat(ocupado).some(function (o) {
          return caixa[0] < o[2] && o[0] < caixa[2] && caixa[1] < o[3] && o[1] < caixa[3];
        })) return;
        nomes.push(caixa);
        g.fillStyle = 'rgba(255,255,255,.85)';
        g.fillRect(caixa[0], caixa[1], caixa[2] - caixa[0], caixa[3] - caixa[1]);
        g.fillStyle = '#06183C';
        g.fillText(nome, t[0], t[1] - 7);
      });
      if (escolhido !== null) {                 // o balão do vértice tocado
        var texto = (d.codigos[escolhido] || ('Vértice ' + (escolhido + 1))) + ' · ' + (d.estimados[escolhido]
          ? 'sem cota medida' : d.contorno[escolhido][2].toFixed(1).replace('.', ',') + ' m');
        g.font = '600 13px system-ui, sans-serif';
        var lw = g.measureText(texto).width + 16, p0 = pontos[escolhido];
        var bx = Math.min(Math.max(p0[0] - lw / 2, 6), larg - lw - 6), by = p0[1] - 40;
        g.fillStyle = '#06183C';
        g.fillRect(bx, by, lw, 26);
        g.fillStyle = '#FFFFFF';
        g.textAlign = 'left';
        g.fillText(texto, bx + 8, by + 17);
        g.textAlign = 'center';
      }
      // o norte, no canto de cima à direita
      var du = -sa, dv = ca * se, comp = Math.hypot(du, dv) || 1;
      du /= comp; dv = -dv / comp;
      var mx = larg - 34, my = 78;
      g.strokeStyle = g.fillStyle = '#141A1F';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mx - du * 16, my - dv * 16);
      g.lineTo(mx + du * 10, my + dv * 10);
      g.stroke();
      g.beginPath();
      g.moveTo(mx + du * 17, my + dv * 17);
      g.lineTo(mx + du * 6 - dv * 5, my + dv * 6 + du * 5);
      g.lineTo(mx + du * 6 + dv * 5, my + dv * 6 - du * 5);
      g.fill();
      g.font = '700 13px system-ui, sans-serif';
      g.fillText('N', mx + du * 28, my + dv * 28 + 5);
    }

    var pedido = false;
    function pedir() {
      if (pedido) return;
      pedido = true;
      raiz.requestAnimationFrame(function () { pedido = false; desenhar(); });
    }

    var dedos = {}, toque = 0;
    function lista() { return Object.keys(dedos).map(function (k) { return dedos[k]; }); }
    function abertura() { var l = lista(); return Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]); }
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', function (ev) {
      dedos[ev.pointerId] = [ev.clientX, ev.clientY];
      if (canvas.setPointerCapture) try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura */ }
      var agora = Date.now();
      if (lista().length === 1 && agora - toque < 300) { vista.az = d.azimute; vista.el = 34; vista.zoom = 1; pedir(); }
      toque = agora;
    });
    canvas.addEventListener('pointermove', function (ev) {
      var antes = dedos[ev.pointerId];
      if (!antes) return;
      var n = lista().length, a0 = n === 2 ? abertura() : 0;
      dedos[ev.pointerId] = [ev.clientX, ev.clientY];
      if (n === 1) {
        vista.az = (vista.az + (ev.clientX - antes[0]) * 0.4 + 360) % 360;
        vista.el = Math.min(90, Math.max(8, vista.el + (ev.clientY - antes[1]) * 0.3));
      } else if (n === 2 && a0 > 0) {
        vista.zoom = Math.min(8, Math.max(0.5, vista.zoom * abertura() / a0));
      }
      pedir();
    });
    function soltar(ev) { delete dedos[ev.pointerId]; }
    var desceu = null;
    canvas.addEventListener('pointerdown', function (ev) { desceu = lista().length === 1 ? [ev.clientX, ev.clientY] : null; });
    canvas.addEventListener('pointerup', function (ev) {      // toque sem arrastar: o vértice mais perto do dedo
      if (!desceu || Math.hypot(ev.clientX - desceu[0], ev.clientY - desceu[1]) > 6) return;
      var r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, melhor = null, perto = 24;
      pontos.forEach(function (t, i) {
        var dist = Math.hypot(t[0] - x, t[1] - y);
        if (dist < perto) { perto = dist; melhor = i; }
      });
      escolhido = melhor;
      pedir();
    });
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      vista.zoom = Math.min(8, Math.max(0.5, vista.zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
      pedir();
    }, { passive: false });
    raiz.addEventListener('resize', pedir);
    desenhar();
    return { vista: vista, desenhar: desenhar };
  }

  raiz.CwfRelevo3d = { criar: criar, altura: altura, gradiente: gradiente };
  if (typeof module !== 'undefined' && module.exports) module.exports = raiz.CwfRelevo3d;
})(typeof window !== 'undefined' ? window : globalThis);
